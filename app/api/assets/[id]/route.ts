import { route } from '@/lib/api';
import { authorizeAssetRead, signedAssetURL, streamPublicImageAsset } from '@/lib/assets';
import { isR2Path, r2PublicUrl } from '@/lib/r2';
import { storageStream } from '@/lib/storage';
import { isDbLessPreview, proxyPreviewGet } from '@/lib/preview-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const GET = route(async (request: Request, context: { params: Promise<{ id: string }> }) => {
  if (isDbLessPreview()) return proxyPreviewGet(request);
  const { id } = await context.params;
  const asset = await authorizeAssetRead(id);
  if (asset.isPublic && asset.kind === 'image') {
    const cached = await streamPublicImageAsset(asset);
    if (cached) return cached;
  }
  // Redirect public R2 audio/video/pdf assets directly to the custom edge CDN before any Worker Range-streaming proxy.
  // Cloudflare R2 custom domains handle HTTP Range (206 Partial Content) natively at the edge with zero Worker CPU/aborts.
  const publicEdgeUrl = asset.isPublic ? r2PublicUrl(asset.pathname) : null;
  if (publicEdgeUrl) {
    return new Response(null, {
      status: 307,
      headers: {
        Location: publicEdgeUrl,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600, s-maxage=86400',
        'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }
  // Support HTTP Range streaming on R2 for private (non-public) assets when requested through the API
  const range = request.headers.get('range') || '';
  if (range && isR2Path(asset.pathname) && /^bytes=\d*-\d*$/.test(range.trim())) {
    const streamed = await storageStream(asset.pathname, { range: range.trim() });
    if (streamed) {
      const headers = new Headers({
        'Content-Type': asset.content_type || 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'private, no-store, max-age=0',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        Vary: 'Cookie',
      });
      for (const h of ['content-length', 'content-range', 'etag', 'last-modified']) {
        const val = streamed.headers.get(h);
        if (val) headers.set(h, val);
      }
      return new Response(streamed.body, { status: streamed.status, headers });
    }
  }
  const url = await signedAssetURL(asset);
  return new Response(null, {
    status: 307,
    headers: {
      Location: url,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store, max-age=0',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Cookie',
    },
  });
});
