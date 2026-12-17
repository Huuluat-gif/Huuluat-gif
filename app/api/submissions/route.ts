import { randomUUID } from 'node:crypto';
import { getSQL } from '@/lib/db';
import { requireUser } from '@/lib/auth/server';
import { route, json, assertSameOrigin, parseBody, HttpError } from '@/lib/api';
import { rateLimit } from '@/lib/rate-limit';
import { r2HeadObject } from '@/lib/r2';
import { safeOriginalName } from '@/lib/assets';
import {
  MAX_SUBMISSION_BYTES,
  assertSubmissionPath,
  createSubmissionSchema,
  ensureSubmissionsTable,
  normalizeShareUrl,
  serializeSubmission,
  type SubmissionRow,
} from '@/lib/submissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/submissions
 * Lists the signed-in reader's own shared ebooks and their review status.
 */
export const GET = route(async () => {
  const user = await requireUser();
  await ensureSubmissionsTable();
  const sql = getSQL();
  const rows = await sql`
    SELECT *
    FROM lowf_book_submissions
    WHERE user_id = ${user.id}
    ORDER BY created_at DESC
    LIMIT 50
  `;
  return json({
    submissions: (rows as unknown as SubmissionRow[]).map((r) => serializeSubmission(r, false)),
  });
});

/**
 * POST /api/submissions
 * Saves a reader's shared ebook (direct R2 PDF/EPUB <= 50 MB, external HTTPS link, or both)
 * into the Admin review queue.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const user = await requireUser();
  await rateLimit(`submission-create:${user.id}`, 10, 86400);
  await ensureSubmissionsTable();

  const body = await parseBody(request, createSubmissionSchema, 8192);
  const externalUrl = normalizeShareUrl(body.externalUrl);
  const rawPath = body.filePathname.trim();

  if (!rawPath && !externalUrl) {
    throw new HttpError(400, 'Vui lòng đính kèm tệp PDF/EPUB hoặc dán đường dẫn chia sẻ (Google Drive, link ebook…).');
  }

  let filePathname = '';
  let fileName = '';
  let fileType = '';
  let fileBytes = 0;

  if (rawPath) {
    const ext = assertSubmissionPath(rawPath, user.id);
    const meta = await r2HeadObject(rawPath);
    if (!Number.isSafeInteger(meta.size) || meta.size <= 0 || meta.size > MAX_SUBMISSION_BYTES) {
      throw new HttpError(400, 'Tệp tải lên chưa hợp lệ hoặc vượt quá 50 MB.');
    }
    filePathname = rawPath;
    fileType = ext === 'pdf' ? 'application/pdf' : 'application/epub+zip';
    fileName = safeOriginalName(body.fileName) || `${body.title.slice(0, 80)}.${ext}`;
    fileBytes = meta.size;
  }

  const submissionType: 'file' | 'link' | 'both' =
    filePathname && externalUrl ? 'both' : filePathname ? 'file' : 'link';

  const id = randomUUID();
  const sql = getSQL();
  const rows = await sql`
    INSERT INTO lowf_book_submissions (
      id, user_id, user_name, user_email,
      title, author, category, language, note,
      submission_type, file_pathname, file_name, file_type, file_bytes,
      external_url, status
    )
    VALUES (
      ${id}::uuid, ${user.id}, ${user.name.slice(0, 100)}, ${user.email.slice(0, 160)},
      ${body.title}, ${body.author}, ${body.category}, ${body.language}, ${body.note},
      ${submissionType}, ${filePathname}, ${fileName}, ${fileType}, ${fileBytes},
      ${externalUrl}, 'pending'
    )
    RETURNING *
  `;

  return json(
    { submission: serializeSubmission(rows[0] as unknown as SubmissionRow, false) },
    201
  );
});
