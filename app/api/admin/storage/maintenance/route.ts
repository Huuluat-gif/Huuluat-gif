import { getSQL } from '@/lib/db';
import { requireAdmin } from '@/lib/auth/server';
import { route, json, HttpError } from '@/lib/api';
import { r2ListAllObjects, r2DeleteObjects, r2CopyToStandard } from '@/lib/r2';

export const dynamic = 'force-dynamic';

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const R2_KEY_RE = /r2\/[A-Za-z0-9/_\-.]+/g;

async function buildProtectedKeySet() {
  const sql = getSQL();
  const [contentRows, designRows, profileRows, assetRows, submissionRows] = await Promise.all([
    // NEVER touch any published content (books, tracks, posts, videos, plans)
    sql`SELECT (data - 'chapters' - 'description' - 'summary')::text AS meta FROM lowf_content WHERE status = 'published'`,
    sql`SELECT settings::text AS meta FROM lowf_design_versions`,
    sql`SELECT COALESCE(avatar_url, '') AS meta FROM lowf_profiles WHERE avatar_url IS NOT NULL`,
    sql`SELECT id::text AS id, pathname FROM lowf_assets`,
    sql`SELECT file_pathname FROM lowf_book_submissions WHERE status IN ('pending', 'received', 'published') AND file_pathname <> ''`.catch(() => [] as Record<string, unknown>[]),
  ]);

  const protectedAssetIds = new Set<string>();
  const protectedKeys = new Set<string>();

  const collect = (text: string) => {
    for (const m of text.match(UUID_RE) || []) protectedAssetIds.add(m.toLowerCase());
    for (const m of text.match(R2_KEY_RE) || []) protectedKeys.add(m.replace(/^\/+/, ''));
  };

  for (const r of contentRows) collect(String(r.meta || ''));
  for (const r of designRows) collect(String(r.meta || ''));
  for (const r of profileRows) collect(String(r.meta || ''));
  for (const r of submissionRows) {
    const k = String((r as Record<string, unknown>).file_pathname || '').replace(/^\/+/, '');
    if (k) protectedKeys.add(k);
  }

  const assetByKey = new Map<string, string>();
  for (const a of assetRows) {
    const id = String(a.id).toLowerCase();
    const key = String(a.pathname || '').replace(/^\/+/, '');
    if (!key) continue;
    assetByKey.set(key, id);
    if (protectedAssetIds.has(id)) {
      protectedKeys.add(key);
    }
  }

  return { protectedKeys, assetByKey, publishedItemCount: contentRows.length };
}

export const GET = route(async () => {
  await requireAdmin();
  const [objects, { protectedKeys, publishedItemCount }] = await Promise.all([
    r2ListAllObjects(),
    buildProtectedKeySet(),
  ]);

  let protectedBytes = 0;
  let protectedCount = 0;
  let orphanBytes = 0;
  let orphanCount = 0;
  let iaBytes = 0;
  let iaCount = 0;
  const orphanSamples: Array<{ key: string; mb: number }> = [];

  for (const obj of objects) {
    const isKeep = obj.key.startsWith('r2/_cache/') || protectedKeys.has(obj.key);
    if (isKeep) {
      protectedCount++;
      protectedBytes += obj.size;
    } else {
      orphanCount++;
      orphanBytes += obj.size;
      if (orphanSamples.length < 15) {
        orphanSamples.push({ key: obj.key, mb: Number((obj.size / 1024 / 1024).toFixed(2)) });
      }
    }
    if (obj.storageClass.toUpperCase() !== 'STANDARD') {
      iaCount++;
      iaBytes += obj.size;
    }
  }

  return json({
    publishedItemCount,
    totalObjects: objects.length,
    totalGB: Number((objects.reduce((s, o) => s + o.size, 0) / 1024 / 1024 / 1024).toFixed(3)),
    protected: { count: protectedCount, gb: Number((protectedBytes / 1024 / 1024 / 1024).toFixed(3)) },
    orphans: { count: orphanCount, gb: Number((orphanBytes / 1024 / 1024 / 1024).toFixed(3)), samples: orphanSamples },
    infrequentAccess: { count: iaCount, gb: Number((iaBytes / 1024 / 1024 / 1024).toFixed(3)) },
  });
});

export const POST = route(async (request) => {
  await requireAdmin();
  const body = (await request.json().catch(() => ({}))) as { action?: string; limit?: number };
  const action = String(body.action || '');
  const limit =
    action === 'delete-orphans'
      ? Math.max(1, Math.min(800, Number(body.limit) || 500))
      : Math.max(1, Math.min(35, Number(body.limit) || 25));

  if (action === 'delete-orphans') {
    const [objects, { protectedKeys, assetByKey }] = await Promise.all([
      r2ListAllObjects(),
      buildProtectedKeySet(),
    ]);
    const orphans = objects.filter((o) => !o.key.startsWith('r2/_cache/') && !protectedKeys.has(o.key));
    const batch = orphans.slice(0, limit);
    const keys = batch.map((o) => o.key);
    const deleted = await r2DeleteObjects(keys);
    const freedBytes = batch.reduce((s, o) => s + o.size, 0);

    // Clean matching orphan rows in lowf_assets
    const orphanAssetIds = keys.map((k) => assetByKey.get(k)).filter((id): id is string => Boolean(id));
    if (orphanAssetIds.length) {
      const sql = getSQL();
      await sql`DELETE FROM lowf_assets WHERE id = ANY(${orphanAssetIds}::uuid[])`;
    }

    return json({
      action,
      deleted,
      freedMB: Number((freedBytes / 1024 / 1024).toFixed(2)),
      remainingOrphans: Math.max(0, orphans.length - batch.length),
    });
  }

  if (action === 'migrate-standard') {
    const objects = await r2ListAllObjects();
    const iaObjects = objects.filter((o) => o.storageClass.toUpperCase() !== 'STANDARD');
    const batch = iaObjects.slice(0, limit);
    let migrated = 0;
    let failed = 0;
    // Process in parallel chunks of 6 to stay well within Cloudflare Worker subrequest & CPU limits
    for (let i = 0; i < batch.length; i += 6) {
      const chunk = batch.slice(i, i + 6);
      const results = await Promise.all(chunk.map((o) => r2CopyToStandard(o.key).catch(() => false)));
      for (const ok of results) {
        if (ok) migrated++;
        else failed++;
      }
    }
    return json({
      action,
      migrated,
      failed,
      remainingIa: Math.max(0, iaObjects.length - migrated),
    });
  }

  throw new HttpError(400, 'Action không hợp lệ (hỗ trợ delete-orphans, migrate-standard).');
});
