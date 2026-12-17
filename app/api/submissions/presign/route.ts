import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { route, json, assertSameOrigin, parseBody, HttpError } from '@/lib/api';
import { requireUser } from '@/lib/auth/server';
import { rateLimit } from '@/lib/rate-limit';
import { isR2Configured, r2PresignUrl } from '@/lib/r2';
import {
  MAX_SUBMISSION_BYTES,
  assertSubmissionPath,
  resolveSubmissionFileSpec,
} from '@/lib/submissions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const presignSchema = z.object({
  originalName: z.string().trim().min(1).max(240),
  contentType: z.string().trim().max(120).optional().default(''),
  byteSize: z.number().int().positive(),
});

/**
 * POST /api/submissions/presign
 * Issues a short-lived Cloudflare R2 Presigned PUT URL for a logged-in reader
 * to upload a shared PDF/EPUB (<= 50 MB) straight from browser to R2.
 * Isolated under `r2/lowf/submissions/<userId>/<uuid>.<ext>`.
 */
export const POST = route(async (request: Request) => {
  assertSameOrigin(request);
  const user = await requireUser();
  await rateLimit(`submission-presign:${user.id}`, 15, 3600);

  if (!isR2Configured()) {
    throw new HttpError(503, 'Kho lưu trữ tệp chia sẻ tạm thời chưa sẵn sàng.');
  }

  const body = await parseBody(request, presignSchema, 4096);
  if (body.byteSize > MAX_SUBMISSION_BYTES) {
    throw new HttpError(413, 'Tệp chia sẻ vượt quá giới hạn 50 MB. Bạn có thể gửi bằng link Google Drive nhé!');
  }

  const spec = resolveSubmissionFileSpec(body.originalName, body.contentType);
  const pathname = `r2/lowf/submissions/${user.id}/${randomUUID()}.${spec.ext}`;
  assertSubmissionPath(pathname, user.id);

  return json({
    pathname,
    uploadUrl: r2PresignUrl('PUT', pathname, 900),
    contentType: spec.contentType,
    ext: spec.ext,
    safeName: spec.safeName,
  });
});
