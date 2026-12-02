/**
 * In-memory short-TTL cache for the public catalog snapshot used by `/api/bootstrap`.
 * Eliminates repeated 4-5s PostgreSQL TOAST scans across warm serverless/Worker invocations
 * while invalidating immediately whenever an admin edits, archives, restores, or publishes.
 */

export interface CachedCatalogRow {
  kind: string;
  id: string;
  data: Record<string, unknown>;
  status: string;
  chapter_count: number;
  pdf_bytes: number;
}

export interface CachedCatalogSnapshot {
  rows: CachedCatalogRow[];
  publishedDesign: Record<string, unknown> | null;
  expiresAt: number;
  staleUntil: number;
}

const FRESH_TTL_MS = 180_000;
const STALE_TTL_MS = 1_800_000;
let cached: CachedCatalogSnapshot | null = null;
let inflight: Promise<CachedCatalogSnapshot> | null = null;

function refreshInBackground(
  loader: () => Promise<{ rows: CachedCatalogRow[]; publishedDesign: Record<string, unknown> | null }>
): Promise<CachedCatalogSnapshot> {
  if (inflight) return inflight;
  inflight = loader()
    .then(({ rows, publishedDesign }) => {
      const now = Date.now();
      const snap: CachedCatalogSnapshot = {
        rows,
        publishedDesign,
        expiresAt: now + FRESH_TTL_MS,
        staleUntil: now + STALE_TTL_MS,
      };
      cached = snap;
      inflight = null;
      return snap;
    })
    .catch((err) => {
      inflight = null;
      throw err;
    });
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
    // Serve warm snapshot instantaneously while refreshing in the background
    void refreshInBackground(loader).catch(() => {});
    return cached;
  }
  return refreshInBackground(loader);
}

export function invalidateBootstrapCache(): void {
  cached = null;
  inflight = null;
}
