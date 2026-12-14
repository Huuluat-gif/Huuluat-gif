import { randomUUID } from 'node:crypto';
import { getSQL } from '@/lib/db';
import { requireAdmin } from '@/lib/auth/server';
import { route, json, assertSameOrigin, HttpError } from '@/lib/api';
import { normalizeItem, adminItem } from '@/lib/content';
import { rateLimit } from '@/lib/rate-limit';
import { invalidateBootstrapCache } from '@/lib/bootstrap-cache';
import { isR2Configured, r2PutObject } from '@/lib/r2';
import { idSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_COVER_BYTES = 4 * 1024 * 1024;
const MAX_CHAPTERS_BYTES = 12 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

async function gzipBuffer(buf: Buffer): Promise<{ data: Uint8Array; encoding?: string }> {
  try {
    if (typeof CompressionStream !== 'undefined' && buf.byteLength > 2048) {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      void writer.write(new Uint8Array(buf)).then(() => writer.close());
      const out = new Uint8Array(await new Response(cs.readable).arrayBuffer());
      if (out.byteLength > 0 && out.byteLength < buf.byteLength * 0.92) {
        return { data: out, encoding: 'gzip' };
      }
    }
  } catch {
    // Fall back safely to raw UTF-8 JSON if runtime lacks CompressionStream
  }
  return { data: buf };
}

/**
 * GET /api/admin/content/books/import-r2
 * Returns existing book IDs so resumable bulk imports skip already-uploaded titles cleanly.
 */
export const GET = route(async () => {
  await requireAdmin();
  const sql = getSQL();
  const rows = await sql`SELECT id FROM lowf_content WHERE kind = 'books'`;
  return json({ existingIds: rows.map((r) => String(r.id)) });
});

/**
 * POST /api/admin/content/books/import-r2
 * Atomic, zero-Neon-bloat book importer for R2-backed chapter books (e.g. CC0 Public Domain):
 * - Stores parsed chapters JSON on Cloudflare R2 (`r2/books/chapters/<id>.json`)
 * - Stores cover image on Cloudflare R2 (`r2/lowf/<owner>/image/<uuid>.<ext>`) + `lowf_assets`
 * - Stores only tiny ~750-byte metadata row in Neon PostgreSQL `lowf_content`
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const user = await requireAdmin();
  await rateLimit(`admin-import-r2:${user.id}`, 6000, 3600);

  const reqOrigin = new URL(request.url).origin;
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json')) {
    const body = (await request.json().catch(() => ({}))) as { action?: string };
    if (body.action === 'invalidate') {
      await invalidateBootstrapCache(reqOrigin);
      return json({ ok: true });
    }
    throw new HttpError(400, 'Hành động không hợp lệ.');
  }

  if (!isR2Configured()) {
    throw new HttpError(503, 'Cloudflare R2 chưa được cấu hình.');
  }

  const form = await request.formData();
  const mode = String(form.get('mode') || '');
  if (mode === 'cover-only') {
    const bookId = idSchema.parse(String(form.get('bookId') || '').trim());
    const coverFile = form.get('cover');
    if (!(coverFile instanceof File) || coverFile.size <= 0 || coverFile.size > MAX_COVER_BYTES) {
      throw new HttpError(400, 'Thiếu hoặc vượt quá kích thước ảnh bìa (tối đa 4 MB).');
    }
    const imgType = (coverFile.type || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_IMAGE_TYPES[imgType] || 'jpg';
    const finalType = ALLOWED_IMAGE_TYPES[imgType] ? imgType : 'image/jpeg';
    const covBuf = Buffer.from(await coverFile.arrayBuffer());
    const newAssetId = randomUUID();
    const coverPathname = `r2/lowf/${user.id}/image/${newAssetId}.${ext}`;
    await r2PutObject(coverPathname, covBuf, finalType, {
      cacheControl: 'public, max-age=31536000, immutable',
    });
    const coverSource = String(form.get('coverSource') || 'Real Book Cover').slice(0, 155);
    const sql = getSQL();
    await sql`
      INSERT INTO lowf_assets (id, owner_id, pathname, kind, content_type, byte_size, original_name)
      VALUES (${newAssetId}::uuid, ${user.id}, ${coverPathname}, 'image', ${finalType}, ${covBuf.byteLength}, ${`${bookId}.${ext}`})
      ON CONFLICT (pathname) DO UPDATE SET byte_size = EXCLUDED.byte_size
    `;
    const patch = JSON.stringify({ coverAssetId: newAssetId, coverSource });
    const updated = await sql`
      UPDATE lowf_content
      SET data = (data - 'cover') || ${patch}::jsonb,
          updated_at = now()
      WHERE kind = 'books' AND id = ${bookId}
      RETURNING id
    `;
    if (!updated.length) throw new HttpError(404, 'Không tìm thấy sách cần đổi bìa.');
    if (form.get('invalidate') === '1') {
      await invalidateBootstrapCache(reqOrigin);
    }
    return json({ ok: true, id: bookId, coverAssetId: newAssetId, coverBytes: covBuf.byteLength });
  }

  const metaRaw = String(form.get('meta') || '');
  if (!metaRaw) throw new HttpError(400, 'Thiếu metadata sách.');

  let metaObj: Record<string, unknown>;
  try {
    metaObj = JSON.parse(metaRaw) as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'Metadata JSON không hợp lệ.');
  }

  const id = idSchema.parse(String(metaObj.id || '').trim());
  const skipIfExists = form.get('skipIfExists') === '1';
  const sql = getSQL();

  if (skipIfExists) {
    const exists = await sql`
      SELECT id FROM lowf_content WHERE kind = 'books' AND id = ${id} LIMIT 1
    `;
    if (exists.length) {
      return json({ skipped: true, id });
    }
  }

  const chaptersFile = form.get('chapters');
  if (!(chaptersFile instanceof File) || chaptersFile.size <= 0 || chaptersFile.size > MAX_CHAPTERS_BYTES) {
    throw new HttpError(400, 'Thiếu hoặc vượt quá kích thước tệp chương JSON (tối đa 12 MB).');
  }
  const chaptersBuf = Buffer.from(await chaptersFile.arrayBuffer());
  let chapterCount = 0;
  try {
    const parsed = JSON.parse(chaptersBuf.toString('utf8')) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('empty');
    }
    chapterCount = parsed.length;
  } catch {
    throw new HttpError(400, 'Tệp chương JSON không đúng định dạng mảng chương.');
  }

  const chaptersR2Key = `r2/books/chapters/${id}.json`;
  const compressedChapters = await gzipBuffer(chaptersBuf);
  const coverFile = form.get('cover');
  let coverAssetId = typeof metaObj.coverAssetId === 'string' ? metaObj.coverAssetId : '';
  let coverBytes = 0;

  if (coverFile instanceof File && coverFile.size > 0) {
    if (coverFile.size > MAX_COVER_BYTES) {
      throw new HttpError(413, 'Ảnh bìa vượt quá 4 MB.');
    }
    const imgType = (coverFile.type || 'image/jpeg').split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_IMAGE_TYPES[imgType] || 'jpg';
    const finalType = ALLOWED_IMAGE_TYPES[imgType] ? imgType : 'image/jpeg';
    const covBuf = Buffer.from(await coverFile.arrayBuffer());
    const newAssetId = randomUUID();
    const coverPathname = `r2/lowf/${user.id}/image/${newAssetId}.${ext}`;
    await Promise.all([
      r2PutObject(chaptersR2Key, compressedChapters.data, 'application/json; charset=utf-8', {
        cacheControl: 'public, max-age=31536000, immutable',
        contentEncoding: compressedChapters.encoding,
      }),
      r2PutObject(coverPathname, covBuf, finalType, {
        cacheControl: 'public, max-age=31536000, immutable',
      }),
    ]);
    await sql`
      INSERT INTO lowf_assets (id, owner_id, pathname, kind, content_type, byte_size, original_name)
      VALUES (${newAssetId}::uuid, ${user.id}, ${coverPathname}, 'image', ${finalType}, ${covBuf.byteLength}, ${`${id}.${ext}`})
      ON CONFLICT (pathname) DO UPDATE SET byte_size = EXCLUDED.byte_size
    `;
    coverAssetId = newAssetId;
    coverBytes = covBuf.byteLength;
  } else {
    await r2PutObject(chaptersR2Key, compressedChapters.data, 'application/json; charset=utf-8', {
      cacheControl: 'public, max-age=31536000, immutable',
      contentEncoding: compressedChapters.encoding,
    });
  }

  const cleanMeta: Record<string, unknown> = {
    ...metaObj,
    id,
    chaptersR2Key,
    chapterCount,
    fileBytes: compressedChapters.data.byteLength + coverBytes,
    ...(coverAssetId ? { coverAssetId } : {}),
  };
  delete cleanMeta.chapters;

  const item = normalizeItem('books', cleanMeta);
  item.id = id;

  await sql`
    INSERT INTO lowf_content(kind, id, data, status)
    VALUES('books', ${id}, ${JSON.stringify(item)}::jsonb, ${String(item.status)})
    ON CONFLICT(kind, id) DO UPDATE
      SET data = EXCLUDED.data,
          status = EXCLUDED.status,
          updated_at = now()
  `;

  if (form.get('invalidate') === '1') {
    await invalidateBootstrapCache(reqOrigin);
  }

  return json({ saved: adminItem(item), chaptersBytes: chaptersBuf.byteLength, coverBytes }, 201);
});
