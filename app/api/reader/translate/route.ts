import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { getUser } from '@/lib/auth/server';
import { route } from '@/lib/api';
import { getTrustedClientIp } from '@/lib/env';
import { isDbLessPreview } from '@/lib/preview-proxy';
import { rateLimit } from '@/lib/rate-limit';
import { lookupTranslation, translationQuerySchema } from '@/lib/reader/translation';

export const dynamic = 'force-dynamic';
export const GET = route(async request => {
  const reqUrl = new URL(request.url);
  const params = reqUrl.searchParams;
  const query = translationQuerySchema.parse({ text: params.get('text') || '', source: params.get('source') || 'auto', target: params.get('target') || 'vi' });

  // Fast Cloudflare Edge Cache for repeated translations (7 days) -> ~20ms response & shields upstream quotas
  const edgeCache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheHash = createHash('sha256')
    .update(`${query.source}|${query.target}|${query.text.toLowerCase()}`)
    .digest('hex')
    .slice(0, 32);
  const edgeCacheReq = edgeCache ? new Request(`${reqUrl.origin}/__lowf_tr_v2_${cacheHash}__.json`, { method: 'GET' }) : null;
  if (edgeCache && edgeCacheReq) {
    try {
      const hit = await edgeCache.match(edgeCacheReq);
      if (hit) {
        const headers = new Headers(hit.headers);
        headers.set('X-Lowf-Translate-Cache', 'EDGE-HIT');
        return new Response(hit.body, { status: 200, headers });
      }
    } catch {}
  }

  if (!isDbLessPreview()) {
    const hasSessionCookie = request.headers.get('cookie')?.includes('__Secure-neon-auth.session_token=');
    const user = hasSessionCookie ? await getUser().catch(() => null) : null;
    // Trust only platform-verified ingress headers (Cloudflare CF-Connecting-IP or Vercel).
    const forwarded = getTrustedClientIp(request);
    const guest = createHash('sha256').update(isIP(forwarded) ? forwarded : 'shared-guest').digest('hex').slice(0, 32);
    await rateLimit(user ? `reader-translate:user:${user.id}` : `reader-translate:guest:${guest}`, user ? 60 : 25, 60);
  }

  const result = await lookupTranslation(query);
  const resp = new Response(JSON.stringify(result), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=604800',
      'X-Content-Type-Options': 'nosniff',
      'X-Lowf-Translate-Cache': 'ORIGIN',
    },
  });
  if (edgeCache && edgeCacheReq) {
    try {
      await edgeCache.put(edgeCacheReq, resp.clone());
    } catch {}
  }
  return resp;
});
