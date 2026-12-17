import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getSQL } from '@/lib/db';
import { requireAdmin } from '@/lib/auth/server';
import { route, json, assertSameOrigin, parseBody, HttpError } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { isR2Path, r2DeleteObjects, r2PresignUrl } from '@/lib/r2';
import {
  buildAttachmentHeader,
  ensureSubmissionsTable,
  serializeSubmission,
  type SubmissionRow,
} from '@/lib/submissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

const uuidSchema = z.uuid();

const patchSchema = z.object({
  status: z.enum(['pending', 'received', 'published', 'rejected']).optional(),
  adminNote: z.string().trim().max(500).optional(),
  action: z.enum(['promote-draft']).optional(),
});

/**
 * GET /api/admin/submissions/[id]
 * Generates a 10-minute Cloudflare R2 presigned attachment download URL so the
 * website owner can save the contributed PDF/EPUB directly to their device.
 */
export const GET = route(async (_request: Request, ctx: Context) => {
  await requireAdmin();
  await ensureSubmissionsTable();
  const { id } = await ctx.params;
  uuidSchema.parse(id);

  const sql = getSQL();
  const rows = (await sql`
    SELECT * FROM lowf_book_submissions WHERE id = ${id}::uuid LIMIT 1
  `) as unknown as SubmissionRow[];

  const row = rows[0];
  if (!row) throw new HttpError(404, 'Không tìm thấy mục chia sẻ này.');
  if (!row.file_pathname || !isR2Path(row.file_pathname)) {
    throw new HttpError(404, 'Mục chia sẻ này không có tệp đính kèm trên R2.');
  }

  const ext = row.file_pathname.toLowerCase().endsWith('.epub') ? 'epub' : 'pdf';
  const contentType = ext === 'epub' ? 'application/epub+zip' : 'application/pdf';
  const { header, filename } = buildAttachmentHeader(row.title || row.file_name, ext);
  const downloadUrl = r2PresignUrl('GET', row.file_pathname, 600, {
    'response-content-disposition': header,
    'response-content-type': contentType,
  });

  return json({ url: downloadUrl, filename, byteSize: Number(row.file_bytes || 0) });
});

/**
 * PATCH /api/admin/submissions/[id]
 * Updates review status/admin note, or promotes an uploaded PDF into a Draft book
 * in Admin Studio -> Sách & Ebook so the owner can attach a cover and publish.
 */
export const PATCH = route(async (request: Request, ctx: Context) => {
  assertSameOrigin(request);
  const user = await requireAdmin();
  await rateLimit(`admin-sub:${user.id}`, 90, 60);
  await ensureSubmissionsTable();

  const { id } = await ctx.params;
  uuidSchema.parse(id);
  const body = await parseBody(request, patchSchema, 4096);

  const sql = getSQL();
  const existingRows = (await sql`
    SELECT * FROM lowf_book_submissions WHERE id = ${id}::uuid LIMIT 1
  `) as unknown as SubmissionRow[];
  const row = existingRows[0];
  if (!row) throw new HttpError(404, 'Không tìm thấy mục chia sẻ này.');

  if (body.action === 'promote-draft') {
    if (!row.file_pathname || !row.file_pathname.toLowerCase().endsWith('.pdf')) {
      throw new HttpError(400, 'Chỉ hỗ trợ tạo nháp trực tiếp từ tệp PDF đã tải lên R2. Với EPUB/link, bạn hãy tải tệp về trước rồi nhập ở mục Sách & Ebook.');
    }
    if (row.published_book_id) {
      return json({
        submission: serializeSubmission(row, true),
        bookId: row.published_book_id,
        alreadyPromoted: true,
      });
    }

    const assetId = randomUUID();
    const assetRows = await sql`
      INSERT INTO lowf_assets (id, owner_id, pathname, kind, content_type, byte_size, original_name)
      VALUES (
        ${assetId}::uuid,
        ${user.id},
        ${row.file_pathname},
        'pdf',
        'application/pdf',
        ${Number(row.file_bytes || 0)},
        ${row.file_name || `${row.title}.pdf`}
      )
      ON CONFLICT (pathname) DO UPDATE SET byte_size = EXCLUDED.byte_size
      RETURNING id::text AS id
    `;
    const finalAssetId = String(assetRows[0]?.id || assetId);
    const bookId = `sub-${id.slice(0, 8)}`;
    const draftBook = {
      id: bookId,
      title: row.title,
      author: row.author || row.user_name || 'Độc giả đóng góp',
      category: row.category || 'kynang',
      format: 'Ebook Free',
      price: 0,
      saleEnabled: false,
      description: row.note
        ? `Sách do bạn đọc ${row.user_name || 'Lowf'} chia sẻ: ${row.note}`
        : `Sách do bạn đọc ${row.user_name || 'Lowf'} đóng góp cho thư viện Lowf.`,
      pdfAssetId: finalAssetId,
      fileBytes: Number(row.file_bytes || 0),
      access: 'free',
      status: 'draft',
      language: row.language === 'en' ? 'en' : 'vi',
      copyrightStatus: 'needs_review',
    };

    await sql`
      INSERT INTO lowf_content (kind, id, data, status)
      VALUES ('books', ${bookId}, ${JSON.stringify(draftBook)}::jsonb, 'draft')
      ON CONFLICT (kind, id) DO NOTHING
    `;

    const updated = (await sql`
      UPDATE lowf_book_submissions
      SET status = 'published',
          published_book_id = ${bookId},
          admin_note = COALESCE(NULLIF(${body.adminNote ?? ''}, ''), admin_note),
          updated_at = now()
      WHERE id = ${id}::uuid
      RETURNING *
    `) as unknown as SubmissionRow[];

    return json({
      submission: serializeSubmission(updated[0], true),
      bookId,
    });
  }

  const nextStatus = body.status ?? row.status;
  const nextNote = body.adminNote !== undefined ? body.adminNote : row.admin_note;

  const updated = (await sql`
    UPDATE lowf_book_submissions
    SET status = ${nextStatus},
        admin_note = ${nextNote},
        updated_at = now()
    WHERE id = ${id}::uuid
    RETURNING *
  `) as unknown as SubmissionRow[];

  return json({ submission: serializeSubmission(updated[0], true) });
});

/**
 * DELETE /api/admin/submissions/[id]
 * Removes the submission record and immediately deletes its R2 file if it is not
 * referenced by a promoted book in lowf_assets, keeping R2 storage clean ($0/month).
 */
export const DELETE = route(async (request: Request, ctx: Context) => {
  assertSameOrigin(request);
  const user = await requireAdmin();
  await rateLimit(`admin-sub:${user.id}`, 90, 60);
  await ensureSubmissionsTable();

  const { id } = await ctx.params;
  uuidSchema.parse(id);

  const sql = getSQL();
  const rows = (await sql`
    DELETE FROM lowf_book_submissions
    WHERE id = ${id}::uuid
    RETURNING *
  `) as unknown as SubmissionRow[];

  const deleted = rows[0];
  if (!deleted) throw new HttpError(404, 'Không tìm thấy mục chia sẻ cần xóa.');

  let r2Deleted = 0;
  if (deleted.file_pathname && isR2Path(deleted.file_pathname)) {
    // Only delete from R2 if not promoted into lowf_assets
    const refs = await sql`
      SELECT 1 FROM lowf_assets WHERE pathname = ${deleted.file_pathname} LIMIT 1
    `;
    if (!refs.length) {
      r2Deleted = await r2DeleteObjects([deleted.file_pathname]).catch(() => 0);
    }
  }

  return json({ ok: true, id, r2Deleted });
});
