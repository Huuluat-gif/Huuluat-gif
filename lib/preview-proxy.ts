import { getCanonicalOrigin, isIsolatedPreviewEnv } from '@/lib/env';

/**
 * Isolated Cloudflare Worker Previews intentionally run without production DB/R2 secrets.
 * When `LOWF_ENV=preview` and `DATABASE_URL` is absent, read-only public catalog/book/asset
 * GET endpoints transparently proxy to the canonical read-only public origin so UI previews
 * render real books, covers, and PDFs without ever needing write credentials.
 */
export function isDbLessPreview(): boolean {
  return isIsolatedPreviewEnv() && !process.env.DATABASE_URL;
}

export async function proxyPreviewGet(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const target = new URL(`${incoming.pathname}${incoming.search}`, getCanonicalOrigin());
  const fwdHeaders = new Headers({ Accept: request.headers.get('accept') || '*/*' });
  const range = request.headers.get('range');
  if (range) fwdHeaders.set('Range', range);

  const upstream = await fetch(target.toString(), {
    method: 'GET',
    headers: fwdHeaders,
    redirect: 'manual',
  });

  const outHeaders = new Headers();
  for (const key of [
    'content-type',
    'content-length',
    'content-range',
    'accept-ranges',
    'location',
    'etag',
    'last-modified',
    'cache-control',
  ]) {
    const val = upstream.headers.get(key);
    if (val) outHeaders.set(key, val);
  }
  outHeaders.set('X-Lowf-Preview-Proxy', '1');
  return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
}
