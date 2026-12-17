import { getSQL } from '@/lib/db';
import { requireUser } from '@/lib/auth/server';
import { route, HttpError } from '@/lib/api';
import { hasMembership } from '@/lib/membership';
import { hasPurchasedBook } from '@/lib/commerce';
import { idSchema } from '@/lib/validation';
import { rateLimit } from '@/lib/rate-limit';
import { isR2Path, r2GetObject, r2PresignUrl, r2PublicUrl } from '@/lib/r2';
import { storageSignedGetUrl } from '@/lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CHAPTERS_R2_KEY_RE = /^r2\/books\/chapters\/[a-zA-Z0-9._-]{1,120}\.json$/;

interface BookChapter {
  title: string;
  paragraphs: string[];
}

function asciiSlug(value: string): string {
  const folded = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (ch) => (ch === 'Đ' ? 'D' : 'd'))
    .replace(/[^a-zA-Z0-9._ -]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  return folded || 'lowf-book';
}

function utf8CleanName(value: string): string {
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 110);
  return cleaned || 'Lowf Book';
}

function buildContentDisposition(title: string, ext: string): { header: string; filename: string } {
  const utf8Base = utf8CleanName(title);
  const asciiBase = asciiSlug(title);
  const filename = `${utf8Base}.${ext}`;
  const asciiFilename = `${asciiBase}.${ext}`;
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return {
    filename,
    header: `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encoded}`,
  };
}

async function loadChaptersFromR2(key: string): Promise<BookChapter[] | null> {
  if (!CHAPTERS_R2_KEY_RE.test(key)) return null;
  try {
    const edgeUrl = r2PublicUrl(key);
    let res: Response | null = null;
    if (edgeUrl) {
      const edgeRes = await fetch(edgeUrl);
      if (edgeRes.ok) res = edgeRes;
    }
    if (!res) {
      res = await r2GetObject(key);
    }
    if (!res) return null;
    const parsed = (await res.json()) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed as BookChapter[];
  } catch {
    return null;
  }
}

/**
 * GET /api/books/[id]/download
 * Authenticated reader download endpoint:
 * - Requires a signed-in account (401 AUTH_REQUIRED for guests).
 * - Respects membership / single-book purchase entitlement for member-only titles.
 * - PDF books: returns a 10-minute Cloudflare R2 presigned GET URL with
 *   `response-content-disposition: attachment` (zero Worker proxy bandwidth, $0 R2 egress).
 * - Chapter books: returns full chapter JSON + metadata + direct cover URL so the browser
 *   packages a standards-compliant EPUB 3.0 locally (zero Worker CPU).
 */
export const GET = route(async (_request, context: { params: Promise<{ id: string }> }) => {
  const user = await requireUser();
  const { id } = await context.params;
  idSchema.parse(id);

  await rateLimit(`book-download:${user.id}`, 30, 3600);

  const sql = getSQL();
  const rows = await sql`
    SELECT
      c.id,
      c.data,
      apdf.pathname AS pdf_pathname,
      apdf.byte_size AS pdf_bytes,
      acov.pathname AS cover_pathname
    FROM lowf_content c
    LEFT JOIN lowf_assets apdf
      ON c.data->>'pdfAssetId' IS NOT NULL
      AND c.data->>'pdfAssetId' ~ '^[0-9a-fA-F-]{36}$'
      AND apdf.id = (c.data->>'pdfAssetId')::uuid
    LEFT JOIN lowf_assets acov
      ON c.data->>'coverAssetId' IS NOT NULL
      AND c.data->>'coverAssetId' ~ '^[0-9a-fA-F-]{36}$'
      AND acov.id = (c.data->>'coverAssetId')::uuid
    WHERE c.kind = 'books' AND c.id = ${id} AND c.status = 'published'
    LIMIT 1
  `;

  const row = rows[0];
  if (!row) {
    throw new HttpError(404, 'Không tìm thấy cuốn sách này.');
  }

  const data = (row.data || {}) as Record<string, unknown>;
  const isMemberOnly = data.access === 'member';
  if (isMemberOnly) {
    const entitled =
      user.isAdmin || (await hasMembership(user.id)) || (await hasPurchasedBook(user.id, id));
    if (!entitled) {
      throw new HttpError(
        403,
        'Cuốn sách này dành cho Thành viên hoặc cần mua trước khi tải về.',
        'MEMBERSHIP_REQUIRED'
      );
    }
  }

  const title = String(data.title || 'Lowf Book').trim();
  const author = String(data.author || 'Lowf Library').trim();
  const language = String(data.language || 'vi').trim();
  const description = String(data.description || '').trim();
  const pdfPathname = typeof row.pdf_pathname === 'string' ? row.pdf_pathname : '';

  const privateHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Cookie',
  };

  if (pdfPathname) {
    const { header, filename } = buildContentDisposition(title, 'pdf');
    let downloadUrl = '';
    if (isR2Path(pdfPathname)) {
      downloadUrl = r2PresignUrl('GET', pdfPathname, 600, {
        'response-content-disposition': header,
        'response-content-type': 'application/pdf',
      });
    } else {
      downloadUrl = await storageSignedGetUrl(pdfPathname, 600);
    }
    return new Response(
      JSON.stringify({
        format: 'pdf',
        filename,
        url: downloadUrl,
        byteSize: Number(row.pdf_bytes || data.fileBytes || 0),
        title,
        author,
      }),
      { status: 200, headers: privateHeaders }
    );
  }

  let chapters: BookChapter[] = Array.isArray(data.chapters) ? (data.chapters as BookChapter[]) : [];
  const chaptersR2Key = typeof data.chaptersR2Key === 'string' ? data.chaptersR2Key : '';
  if (!chapters.length && chaptersR2Key && CHAPTERS_R2_KEY_RE.test(chaptersR2Key)) {
    const loaded = await loadChaptersFromR2(chaptersR2Key);
    if (loaded?.length) chapters = loaded;
  }

  if (!chapters.length) {
    throw new HttpError(404, 'Cuốn sách này chưa có tệp nội dung để tải về.');
  }

  const coverPathname = typeof row.cover_pathname === 'string' ? row.cover_pathname : '';
  const coverUrl =
    (coverPathname && r2PublicUrl(coverPathname)) ||
    (typeof data.coverAssetId === 'string' && data.coverAssetId ? `/api/assets/${data.coverAssetId}` : '');
  const { filename } = buildContentDisposition(title, 'epub');

  return new Response(
    JSON.stringify({
      format: 'epub',
      filename,
      meta: {
        id,
        title,
        author,
        language,
        description,
        coverUrl,
      },
      chapters,
    }),
    { status: 200, headers: privateHeaders }
  );
});
