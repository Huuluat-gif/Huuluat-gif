import { isR2Configured, r2DeleteObjects, r2GetObject, r2PutObject } from './r2';

/**
 * 3-tier cache for the public catalog snapshot used by `/api/bootstrap`:
 *  1. Worker RAM (0ms, 3 min fresh / 30 min stale)
 *  2. Cloudflare R2 persistent JSON snapshot (~50-90ms even on 100% cold Worker isolates,
 *     eliminating the 15-20s PostgreSQL TOAST decompression scan!)
 *  3. Neon PostgreSQL fallback (write-through to R2 + RAM)
 *
 * Invalidated immediately on RAM, R2, and Cloudflare Edge Cache whenever an admin
 * saves/publishes design or updates catalog items.
 */

export interface CachedCatalogRow {
  kind: string;
  id: string;
  data: Record<string, unknown>;
  status: string;
  chapter_count: number;
  pdf_bytes: number;
  cover_pathname?: string | null;
  media_pathname?: string | null;
}

export interface CachedCatalogSnapshot {
  rows: CachedCatalogRow[];
  publishedDesign: Record<string, unknown> | null;
  expiresAt: number;
  staleUntil: number;
}

interface PersistedR2Snapshot {
  v: number;
  savedAt: number;
  rows: CachedCatalogRow[];
  publishedDesign: Record<string, unknown> | null;
}

const FRESH_TTL_MS = 180_000;
const STALE_TTL_MS = 1_800_000;
const R2_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes persistent cold-start shield
const R2_CACHE_KEY = 'r2/_cache/bootstrap-catalog-v3.json';
export const BOOT_EDGE_CACHE_PATH = '/__lowf_boot_edge_v3__.json';

let cached: CachedCatalogSnapshot | null = null;
let inflight: Promise<CachedCatalogSnapshot> | null = null;

async function readR2Snapshot(): Promise<CachedCatalogSnapshot | null> {
  if (!isR2Configured()) return null;
  try {
    const res = await r2GetObject(R2_CACHE_KEY);
    if (!res || !res.ok) return null;
    const parsed = (await res.json()) as PersistedR2Snapshot;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.rows) || !parsed.rows.length) return null;
    const age = Date.now() - Number(parsed.savedAt || 0);
    if (age > R2_MAX_AGE_MS) return null;
    const now = Date.now();
    return {
      rows: parsed.rows,
      publishedDesign: parsed.publishedDesign || null,
      expiresAt: now + Math.max(30_000, FRESH_TTL_MS - Math.min(age, FRESH_TTL_MS - 30_000)),
      staleUntil: now + STALE_TTL_MS,
    };
  } catch {
    return null;
  }
}

async function writeR2Snapshot(
  rows: CachedCatalogRow[],
  publishedDesign: Record<string, unknown> | null
): Promise<void> {
  if (!isR2Configured() || !rows.length) return;
  try {
    const payload: PersistedR2Snapshot = {
      v: 1,
      savedAt: Date.now(),
      rows,
      publishedDesign,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    await r2PutObject(R2_CACHE_KEY, bytes, 'application/json; charset=utf-8', {
      cacheControl: 'no-store',
    });
  } catch {
    // Non-fatal: RAM & DB still serve requests cleanly
  }
}

function refreshFromOrigin(
  loader: () => Promise<{ rows: CachedCatalogRow[]; publishedDesign: Record<string, unknown> | null }>,
  allowR2Read: boolean
): Promise<CachedCatalogSnapshot> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      if (allowR2Read) {
        const fromR2 = await readR2Snapshot();
        if (fromR2) {
          cached = fromR2;
          return fromR2;
        }
      }
      const { rows, publishedDesign } = await loader();
      const now = Date.now();
      const snap: CachedCatalogSnapshot = {
        rows,
        publishedDesign,
        expiresAt: now + FRESH_TTL_MS,
        staleUntil: now + STALE_TTL_MS,
      };
      cached = snap;
      await writeR2Snapshot(rows, publishedDesign);
      return snap;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function getCachedCatalog(): CachedCatalogSnapshot | null {
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }
  return null;
}

export async function getOrLoadPublicCatalog(
  loader: () => Promise<{ rows: CachedCatalogRow[]; publishedDesign: Record<string, unknown> | null }>
): Promise<CachedCatalogSnapshot> {
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached;
  }
  if (cached && cached.staleUntil > now) {
    // Serve warm snapshot instantaneously while refreshing from DB in background
    void refreshFromOrigin(loader, false).catch(() => {});
    return cached;
  }
  return refreshFromOrigin(loader, true);
}

export function invalidateBootstrapCache(origin?: string): Promise<void> {
  cached = null;
  inflight = null;
  const tasks: Promise<unknown>[] = [];
  if (isR2Configured()) {
    tasks.push(r2DeleteObjects([R2_CACHE_KEY]).catch(() => {}));
  }
  const edgeCache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  if (edgeCache && origin) {
    try {
      tasks.push(edgeCache.delete(new Request(`${origin}${BOOT_EDGE_CACHE_PATH}`, { method: 'GET' })).catch(() => {}));
    } catch {}
  }
  return Promise.all(tasks).then(() => undefined);
}
