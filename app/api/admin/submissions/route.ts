import { getSQL } from '@/lib/db';
import { requireAdmin } from '@/lib/auth/server';
import { route, json } from '@/lib/api';
import {
  ensureSubmissionsTable,
  serializeSubmission,
  type SubmissionRow,
} from '@/lib/submissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/submissions
 * Lists all reader-contributed ebooks in the Admin review queue.
 */
export const GET = route(async () => {
  await requireAdmin();
  await ensureSubmissionsTable();
  const sql = getSQL();
  const rows = (await sql`
    SELECT *
    FROM lowf_book_submissions
    ORDER BY
      CASE WHEN status = 'pending' THEN 0 ELSE 1 END,
      created_at DESC
    LIMIT 200
  `) as unknown as SubmissionRow[];

  let pending = 0;
  let received = 0;
  let published = 0;
  let rejected = 0;
  let totalBytes = 0;

  for (const r of rows) {
    if (r.status === 'pending') pending += 1;
    else if (r.status === 'received') received += 1;
    else if (r.status === 'published') published += 1;
    else if (r.status === 'rejected') rejected += 1;
    if (r.file_pathname) totalBytes += Number(r.file_bytes || 0);
  }

  return json({
    submissions: rows.map((r) => serializeSubmission(r, true)),
    counts: {
      total: rows.length,
      pending,
      received,
      published,
      rejected,
      totalMB: Number((totalBytes / 1024 / 1024).toFixed(2)),
    },
  });
});
