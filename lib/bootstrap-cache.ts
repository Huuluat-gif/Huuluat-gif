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
}

const TTL_MS = 60_000;
let cached: CachedCatalogSnapshot | null = null;
let inflight: Promise<CachedCatalogSnapshot> | null = null;

export function getCachedCatalog(): CachedCatalogSnapshot | null {
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }
  return null;
}

export async function getOrLoadPublicCatalog(
  loader: () => Promise<{ rows: CachedCatalogRow[]; publishedDesign: Record<string, unknown> | null }>
): Promise<CachedCatalogSnapshot> {
  const hit = getCachedCatalog();
  if (hit) return hit;
  if (inflight) return inflight;
  inflight = loader()
    .then(({ rows, publishedDesign }) => {
      const snap: CachedCatalogSnapshot = {
        rows,
        publishedDesign,
        expiresAt: Date.now() + TTL_MS,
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

export function invalidateBootstrapCache(): void {
  cached = null;
  inflight = null;
}
