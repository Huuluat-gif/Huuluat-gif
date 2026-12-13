import { getSQL } from '@/lib/db';
import { getUser } from '@/lib/auth/server';
import { route, HttpError } from '@/lib/api';
import { hasMembership } from '@/lib/membership';
import { publicItem } from '@/lib/content';
import { idSchema } from '@/lib/validation';
import { hasPurchasedBook } from '@/lib/commerce';
import { isR2Path, r2GetObject, r2PublicUrl } from '@/lib/r2';
import { storageSignedGetUrl } from '@/lib/storage';
import { isDbLessPreview, proxyPreviewGet } from '@/lib/preview-proxy';

export const dynamic = 'force-dynamic';

const CHAPTERS_R2_KEY_RE = /^r2\/books\/chapters\/[a-zA-Z0-9._-]{1,120}\.json$/;

interface BookChapter {
  title: string;
  paragraphs: string[];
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
 * Ultra-fast book detail endpoint:
 * - Free books bypass session/membership/order SQL round-trips and are Edge-cacheable on Cloudflare CDN.
 * - Supports `?slim=1&ch=<index>` for instant per-chapter EPUB loading (~25 KB instead of ~1.5 MB),
 *   returning `chapterTitles`, `chapterCount`, `chapterIndex`, and ONLY the requested chapter.
 * - PDF books include a short-lived direct Cloudflare R2 signed GET URL (`signedPdfUrl`) so PDF.js
 *   streams HTTP 206 Range chunks directly from R2 APAC (~30-60ms) without bouncing through US serverless.
 */
export const GET = route(async (request, context: { params: Promise<{ id: string }> }) => {
  if (isDbLessPreview()) return proxyPreviewGet(request);
  const { id } = await context.params;
  idSchema.parse(id);

  const url = new URL(request.url);
  const isSlim = url.searchParams.get('slim') === '1';
  const rawCh = Number.parseInt(url.searchParams.get('ch') || '0', 10);
  const requestedCh = Number.isFinite(rawCh) && rawCh >= 0 ? Math.min(rawCh, 2000) : 0;

  const sql = getSQL();

  if (isSlim) {
    const rows = await sql`
      SELECT
        c.kind,
        c.id,
        c.status,
        jsonb_strip_nulls(jsonb_build_object(
          'title', c.data->'title',
          'author', c.data->'author',
          'category', c.data->'category',
          'format', c.data->'format',
          'price', c.data->'price',
          'saleEnabled', c.data->'saleEnabled',
          'description', c.data->'description',
          'cover', c.data->'cover',
          'coverAssetId', c.data->'coverAssetId',
          'pdfAssetId', c.data->'pdfAssetId',
          'chaptersR2Key', c.data->'chaptersR2Key',
          'chapterCount', c.data->'chapterCount',
          'access', c.data->'access',
          'language', c.data->'language',
          'sourceUrl', c.data->'sourceUrl',
          'licenseLabel', c.data->'licenseLabel',
          'sortOrder', c.data->'sortOrder',
          'pageCount', c.data->'pageCount',
          'fileBytes', c.data->'fileBytes'
        )) AS data,
        CASE WHEN c.data ? 'chapters' THEN jsonb_array_length(c.data->'chapters') ELSE 0 END AS chapter_count,
        CASE
          WHEN c.data ? 'chapters' THEN (
            SELECT COALESCE(jsonb_agg(ch->>'title'), '[]'::jsonb)
            FROM jsonb_array_elements(c.data->'chapters') AS ch
          )
          ELSE '[]'::jsonb
        END AS chapter_titles,
        CASE
          WHEN c.data ? 'chapters' THEN COALESCE(c.data->'chapters'->${requestedCh}::int, c.data->'chapters'->0)
          ELSE NULL
        END AS single_chapter,
        a.pathname AS pdf_pathname
      FROM lowf_content c
      LEFT JOIN lowf_assets a
        ON c.data->>'pdfAssetId' IS NOT NULL
        AND c.data->>'pdfAssetId' ~ '^[0-9a-fA-F-]{36}$'
        AND a.id = (c.data->>'pdfAssetId')::uuid
      WHERE c.kind = 'books' AND c.id = ${id} AND c.status = 'published'
      LIMIT 1
    `;
    const row = rows[0];
    if (!row) throw new HttpError(404, 'Không tìm thấy sách.');

    const data = row.data as Record<string, unknown>;
    const isMemberOnly = data.access === 'member';
    let entitled = !isMemberOnly;

    if (isMemberOnly) {
      const user = await getUser();
      entitled =
        !!user &&
        (user.isAdmin || (await hasMembership(user.id)) || (await hasPurchasedBook(user.id, id)));
      if (!entitled) {
        throw new HttpError(
          403,
          'Cần mua sách hoặc có gói thành viên phù hợp để đọc.',
          'MEMBERSHIP_REQUIRED'
        );
      }
    }

    const book = publicItem(row, entitled);
    let chapterCount = Number(row.chapter_count || 0);
    let chapterTitles = Array.isArray(row.chapter_titles)
      ? (row.chapter_titles as string[])
      : [];
    let singleChapter = row.single_chapter;

    const chaptersR2Key = typeof data.chaptersR2Key === 'string' ? data.chaptersR2Key : '';
    if (entitled && chapterCount === 0 && chaptersR2Key && CHAPTERS_R2_KEY_RE.test(chaptersR2Key)) {
      const r2Chapters = await loadChaptersFromR2(chaptersR2Key);
      if (r2Chapters && r2Chapters.length > 0) {
        chapterCount = r2Chapters.length;
        chapterTitles = r2Chapters.map((c, idx) => String(c?.title || `Chương ${idx + 1}`));
        const idx = Math.min(requestedCh, r2Chapters.length - 1);
        singleChapter = r2Chapters[idx];
      }
    }

    const safeChIndex = chapterCount > 0 ? Math.min(requestedCh, chapterCount - 1) : 0;

    book.slim = true;
    book.chapterCount = chapterCount;
    book.chapterTitles = chapterTitles;
    book.chapterIndex = safeChIndex;
    if (entitled && singleChapter) {
      book.chapter = singleChapter;
    }

    let hasEphemeralSignedPdf = false;
    const pdfPathname = typeof row.pdf_pathname === 'string' ? row.pdf_pathname : '';
    if (pdfPathname && entitled && isR2Path(pdfPathname)) {
      try {
        const edgeUrl = !isMemberOnly ? r2PublicUrl(pdfPathname) : null;
        if (edgeUrl) {
          book.signedPdfUrl = edgeUrl;
        } else {
          book.signedPdfUrl = await storageSignedGetUrl(pdfPathname, 900);
          hasEphemeralSignedPdf = true;
        }
      } catch {
        // Non-fatal fallback: client falls back to /api/assets/<pdfAssetId>
      }
    }

    const cacheControl = isMemberOnly
      ? 'private, no-store, max-age=0'
      : hasEphemeralSignedPdf
        ? 'public, max-age=60, s-maxage=180, stale-while-revalidate=120'
        : 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';

    const headers: Record<string, string> = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    };
    if (isMemberOnly) headers.Vary = 'Cookie';

    return new Response(JSON.stringify({ book }), { status: 200, headers });
  }

  const rows = await sql`
    SELECT kind, id, data, status
    FROM lowf_content
    WHERE kind = 'books' AND id = ${id} AND status = 'published'
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) throw new HttpError(404, 'Không tìm thấy sách.');

  const data = row.data as Record<string, unknown>;
  const isMemberOnly = data.access === 'member';
  let entitled = !isMemberOnly;

  if (isMemberOnly) {
    const user = await getUser();
    entitled =
      !!user &&
      (user.isAdmin || (await hasMembership(user.id)) || (await hasPurchasedBook(user.id, id)));
    if (!entitled) {
      throw new HttpError(
        403,
        'Cần mua sách hoặc có gói thành viên phù hợp để đọc.',
        'MEMBERSHIP_REQUIRED'
      );
    }
  }

  const book = publicItem(row, entitled);
  const fullChaptersR2Key = typeof data.chaptersR2Key === 'string' ? data.chaptersR2Key : '';
  if (entitled && (!Array.isArray(book.chapters) || book.chapters.length === 0) && fullChaptersR2Key && CHAPTERS_R2_KEY_RE.test(fullChaptersR2Key)) {
    const r2Chapters = await loadChaptersFromR2(fullChaptersR2Key);
    if (r2Chapters && r2Chapters.length > 0) {
      book.chapters = r2Chapters;
      book.chapterCount = r2Chapters.length;
    }
  }
  let hasDirectR2Pdf = false;
  const pdfAssetId = typeof data.pdfAssetId === 'string' ? data.pdfAssetId : '';
  if (pdfAssetId && entitled) {
    try {
      const assetRows = await sql`
        SELECT pathname FROM lowf_assets WHERE id = ${pdfAssetId}::uuid LIMIT 1
      `;
      const pathname = String(assetRows[0]?.pathname || '');
      if (pathname && isR2Path(pathname)) {
        // 15-minute signed R2 URL allows direct browser Range streaming from Cloudflare R2 APAC
        book.signedPdfUrl = await storageSignedGetUrl(pathname, 900);
        hasDirectR2Pdf = true;
      }
    } catch {
      // Non-fatal fallback: client falls back to /api/assets/<pdfAssetId>
    }
  }

  const cacheControl = isMemberOnly
    ? 'private, no-store, max-age=0'
    : hasDirectR2Pdf
      ? 'public, max-age=60, s-maxage=180, stale-while-revalidate=120'
      : 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  };
  if (isMemberOnly) headers.Vary = 'Cookie';

  return new Response(JSON.stringify({ book }), { status: 200, headers });
});
