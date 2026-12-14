import { z } from 'zod';
import { getSQL } from '@/lib/db';
import { requireAdmin } from '@/lib/auth/server';
import { route, json, assertSameOrigin, parseBody } from '@/lib/api';
import { invalidateBootstrapCache } from '@/lib/bootstrap-cache';
import { r2ListAllObjects } from '@/lib/r2';
import { idSchema } from '@/lib/validation';

export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set([
  'marketing', 'kinhte', 'kynang', 'tamly', 'triethoc', 'tieusu', 'suckhoe', 'thieunhi',
  'phapluat', 'ngoaingu', 'lichsu', 'khoahoc', 'vanhocvn', 'vanhocqt',
  'tieuthuyet', 'kiemhiep', 'ngontinh', 'truyentranh', 'tamlinh', 'trinhtham', 'dacbiet',
]);

const patchItemSchema = z.object({
  id: idSchema,
  title: z.string().trim().min(1).max(160).optional(),
  author: z.string().trim().min(1).max(120).optional(),
  category: z.string().trim().optional(),
  language: z.enum(['vi', 'en']).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  coverSource: z.string().trim().max(160).optional(),
});

const curateBodySchema = z.object({
  deleteIds: z.array(idSchema).max(500).optional(),
  archiveIds: z.array(idSchema).max(500).optional(),
  patches: z.array(patchItemSchema).max(200).optional(),
  invalidate: z.boolean().optional(),
});

/**
 * GET /api/admin/content/books/curate
 * Authoritative live audit cross-checking Neon PostgreSQL (`lowf_content`, `lowf_assets`)
 * against Cloudflare R2 (`r2ListAllObjects`) to pinpoint every broken/missing/tiny/SVG cover
 * and broken PDF/chapters asset.
 */
export const GET = route(async () => {
  await requireAdmin();
  const sql = getSQL();
  const [bookRows, assetRows, r2Objects] = await Promise.all([
    sql`
      SELECT
        id,
        status,
        COALESCE(data->>'title', '') AS title,
        COALESCE(data->>'author', '') AS author,
        COALESCE(data->>'category', '') AS category,
        COALESCE(data->>'language', 'vi') AS language,
        COALESCE(data->>'coverAssetId', '') AS cover_id,
        LEFT(COALESCE(data->>'cover', ''), 32) AS cover_prefix,
        COALESCE(data->>'coverSource', '') AS cover_source,
        COALESCE(data->>'pdfAssetId', '') AS pdf_id,
        COALESCE(data->>'chaptersR2Key', '') AS chapters_r2,
        COALESCE(
          CASE WHEN (data->>'chapterCount') ~ '^[0-9]+$' THEN (data->>'chapterCount')::int ELSE NULL END,
          CASE WHEN data ? 'chapters' THEN jsonb_array_length(data->'chapters') ELSE 0 END
        ) AS chapter_count,
        COALESCE(
          CASE WHEN (data->>'fileBytes') ~ '^[0-9]+$' THEN (data->>'fileBytes')::bigint ELSE 0 END,
          0
        ) AS file_bytes
      FROM lowf_content
      WHERE kind = 'books'
    `,
    sql`SELECT id::text AS id, pathname, kind, byte_size::bigint AS bytes FROM lowf_assets`,
    r2ListAllObjects(),
  ]);

  const r2SizeMap = new Map<string, number>();
  for (const o of r2Objects) r2SizeMap.set(o.key.replace(/^\/+/, ''), o.size);

  const assetMap = new Map<string, { pathname: string; kind: string; bytes: number }>();
  for (const a of assetRows) {
    assetMap.set(String(a.id).toLowerCase(), {
      pathname: String(a.pathname || '').replace(/^\/+/, ''),
      kind: String(a.kind || ''),
      bytes: Number(a.bytes || 0),
    });
  }

  const brokenCovers: Array<{ id: string; title: string; author: string; category: string; reason: string; bytes?: number }> = [];
  const brokenContent: Array<{ id: string; title: string; reason: string }> = [];
  const editorialFallbackCovers: Array<{ id: string; title: string; author: string; category: string; language: string }> = [];
  let publishedCount = 0;

  for (const b of bookRows) {
    const status = String(b.status || '');
    if (status !== 'published') continue;
    publishedCount += 1;
    const id = String(b.id);
    const title = String(b.title || '');
    const author = String(b.author || '');
    const category = String(b.category || '');
    const language = String(b.language || 'vi');
    const coverId = String(b.cover_id || '').toLowerCase();
    const coverPrefix = String(b.cover_prefix || '');
    const coverSource = String(b.cover_source || '');
    const pdfId = String(b.pdf_id || '').toLowerCase();
    const chaptersR2 = String(b.chapters_r2 || '').replace(/^\/+/, '');

    // Check cover integrity
    if (!coverId) {
      brokenCovers.push({
        id,
        title,
        author,
        category,
        reason: coverPrefix.startsWith('data:image/svg') ? 'svg_inline_only' : 'no_cover',
      });
    } else {
      const asset = assetMap.get(coverId);
      if (!asset) {
        brokenCovers.push({ id, title, author, category, reason: 'missing_asset_row' });
      } else if (!r2SizeMap.has(asset.pathname)) {
        brokenCovers.push({ id, title, author, category, reason: 'missing_r2_object' });
      } else {
        const realSize = r2SizeMap.get(asset.pathname) || 0;
        if (realSize < 2500) {
          brokenCovers.push({ id, title, author, category, reason: 'tiny_corrupt_cover', bytes: realSize });
        } else if (coverSource.includes('Editorial')) {
          editorialFallbackCovers.push({ id, title, author, category, language });
        }
      }
    }

    // Check content integrity
    if (pdfId) {
      const pa = assetMap.get(pdfId);
      if (!pa || !r2SizeMap.has(pa.pathname)) {
        brokenContent.push({ id, title, reason: !pa ? 'missing_pdf_asset' : 'missing_pdf_r2' });
      }
    } else if (chaptersR2 && !r2SizeMap.has(chaptersR2)) {
      brokenContent.push({ id, title, reason: 'missing_chapters_r2' });
    }
  }

  return json({
    totalRows: bookRows.length,
    publishedCount,
    r2TotalObjects: r2Objects.length,
    r2TotalGB: Number((r2Objects.reduce((s, o) => s + o.size, 0) / 1024 / 1024 / 1024).toFixed(3)),
    brokenCoverCount: brokenCovers.length,
    brokenCovers: brokenCovers.slice(0, 250),
    brokenContentCount: brokenContent.length,
    brokenContent: brokenContent.slice(0, 100),
    editorialFallbackCount: editorialFallbackCovers.length,
  });
});

/**
 * POST /api/admin/content/books/curate
 * Safe, fast bulk deletion, archiving, and metadata patching (title/author/category/language/status)
 * without touching stored chapters, PDFs, or cover assets.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const user = await requireAdmin();
  const body = await parseBody(request, curateBodySchema, 2 * 1024 * 1024);
  const sql = getSQL();

  let deleted = 0;
  let archived = 0;
  let patched = 0;

  if (body.deleteIds?.length) {
    const rows = await sql`
      DELETE FROM lowf_content
      WHERE kind = 'books' AND id = ANY(${body.deleteIds}::text[])
      RETURNING id
    `;
    deleted = rows.length;
  }

  if (body.archiveIds?.length) {
    const rows = await sql`
      UPDATE lowf_content
      SET status = 'archived',
          data = data || '{"status":"archived"}'::jsonb,
          updated_at = now()
      WHERE kind = 'books' AND id = ANY(${body.archiveIds}::text[])
      RETURNING id
    `;
    archived = rows.length;
  }

  if (body.patches?.length) {
    const normalizedPatches = body.patches
      .map((p) => {
        const patchObj: Record<string, string> = {};
        if (p.title) patchObj.title = p.title;
        if (p.author) patchObj.author = p.author;
        if (p.category && VALID_CATEGORIES.has(p.category)) patchObj.category = p.category;
        if (p.language) patchObj.language = p.language;
        if (p.coverSource) patchObj.coverSource = p.coverSource;
        if (p.status) patchObj.status = p.status;
        return Object.keys(patchObj).length
          ? { id: p.id, patch: patchObj, status: (p.status ?? null) as string | null }
          : null;
      })
      .filter((x): x is { id: string; patch: Record<string, string>; status: string | null } => x !== null);

    if (normalizedPatches.length) {
      // Single set-based SQL UPDATE (runs 100x faster than N sequential round-trips!)
      const rows = await sql`
        UPDATE lowf_content AS c
        SET data = c.data || u.patch,
            status = COALESCE(u.status, c.status),
            updated_at = now()
        FROM jsonb_to_recordset(${JSON.stringify(normalizedPatches)}::jsonb)
          AS u(id text, patch jsonb, status text)
        WHERE c.kind = 'books' AND c.id = u.id
        RETURNING c.id
      `;
      patched = rows.length;
    }
  }

  if (body.invalidate || deleted || archived || patched) {
    await invalidateBootstrapCache(new URL(request.url).origin);
  }

  return json({ ok: true, by: user.id, deleted, archived, patched });
});
