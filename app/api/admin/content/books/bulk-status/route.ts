import { z } from 'zod';
import { getSQL } from '@/lib/db';
import { requireAdmin } from '@/lib/auth/server';
import { route, json, assertSameOrigin, parseBody } from '@/lib/api';
import { idSchema } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { invalidateBootstrapCache } from '@/lib/bootstrap-cache';

export const dynamic = 'force-dynamic';

const bulkStatusSchema = z
  .object({
    ids: z.array(idSchema).min(1).max(500),
    status: z.enum(['archived', 'published', 'draft', 'needs_review']),
  })
  .strict();

export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const user = await requireAdmin();
  await rateLimit(`admin-bulk-status:${user.id}`, 60, 60);

  const { ids, status } = await parseBody(request, bulkStatusSchema);
  const sql = getSQL();
  const rows = await sql`
    UPDATE lowf_content
    SET status = ${status},
        data = jsonb_set(data, '{status}', to_jsonb(${status}::text)),
        updated_at = now()
    WHERE kind = 'books' AND id = ANY(${ids}::text[])
    RETURNING id
  `;

  invalidateBootstrapCache();
  return json({
    updatedCount: rows.length,
    updatedIds: rows.map((r) => String(r.id)),
    status,
  });
});
