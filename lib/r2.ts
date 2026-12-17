import { createHash, createHmac } from 'node:crypto';
import { HttpError } from './api';
import { isIsolatedPreviewEnv } from './env';

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
}

export interface R2ObjectHead {
  size: number;
  contentType: string;
  etag?: string;
  lastModified?: string;
  acceptRanges?: string;
}

export function getR2Config(): R2Config | null {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucket = (
    isIsolatedPreviewEnv()
      ? (process.env.R2_STAGING_BUCKET || process.env.R2_PREVIEW_BUCKET || process.env.R2_BUCKET || '')
      : (process.env.R2_BUCKET || '')
  ).trim();
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { accountId, accessKeyId, secretAccessKey, bucket };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}

export function isR2Path(pathname: string): boolean {
  return (
    pathname.startsWith('r2/') ||
    pathname.startsWith('books/') ||
    pathname.startsWith('covers/') ||
    pathname.startsWith('assets/')
  );
}

export function r2PublicUrl(pathname: string): string | null {
  if (isIsolatedPreviewEnv() || !isR2Path(pathname)) return null;
  const origin = (process.env.R2_PUBLIC_ORIGIN || '').trim().replace(/\/+$/, '');
  if (!origin || !/^https:\/\//i.test(origin)) return null;
  const cleanKey = pathname.replace(/^\/+/, '');
  const encoded = cleanKey.split('/').map(encodeRFC3986).join('/');
  return `${origin}/${encoded}`;
}

function requireR2(): R2Config {
  const cfg = getR2Config();
  if (!cfg) throw new HttpError(503, 'Kho lưu trữ Cloudflare R2 chưa được cấu hình.');
  return cfg;
}

function encodeRFC3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodeKeyPath(bucket: string, key: string): string {
  const cleanKey = key.replace(/^\/+/, '');
  return `/${encodeRFC3986(bucket)}/${cleanKey.split('/').map(encodeRFC3986).join('/')}`;
}

export function sha256Hex(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: string | Buffer, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

function signingKey(secretAccessKey: string, dateStamp: string): Buffer {
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, 'auto');
  const kService = hmac(kRegion, 's3');
  return hmac(kService, 'aws4_request');
}

function amzTimestamps(now = new Date()): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function r2SignedFetch(
  method: 'GET' | 'HEAD' | 'PUT' | 'DELETE' | 'POST',
  key: string,
  options?: {
    body?: Buffer | Uint8Array;
    contentType?: string;
    range?: string;
    cacheControl?: string;
    query?: Record<string, string>;
    extraHeaders?: Record<string, string>;
    retries?: number;
  }
): Promise<Response> {
  const cfg = requireR2();
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = key ? encodeKeyPath(cfg.bucket, key) : `/${encodeRFC3986(cfg.bucket)}`;
  const queryEntries = Object.entries(options?.query || {}).sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0
  );
  const canonicalQuery = queryEntries
    .map(([k, v]) => `${encodeRFC3986(k)}=${encodeRFC3986(v)}`)
    .join('&');
  const maxRetries = Math.max(0, Math.min(4, options?.retries ?? 2));

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const { amzDate, dateStamp } = amzTimestamps();
      const body = options?.body;
      const payloadHash = sha256Hex(body ?? '');

      const headersToSign: Record<string, string> = {
        host,
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
      };
      if (options?.contentType) headersToSign['content-type'] = options.contentType;
      if (options?.cacheControl) headersToSign['cache-control'] = options.cacheControl;
      if (options?.range) headersToSign['range'] = options.range;
      if (options?.extraHeaders) {
        for (const [hk, hv] of Object.entries(options.extraHeaders)) {
          headersToSign[hk.toLowerCase()] = hv;
        }
      }

      const sortedNames = Object.keys(headersToSign).sort();
      const canonicalHeaders = sortedNames.map((k) => `${k}:${headersToSign[k]}\n`).join('');
      const signedHeaders = sortedNames.join(';');

      const canonicalRequest = [
        method,
        canonicalUri,
        canonicalQuery,
        canonicalHeaders,
        signedHeaders,
        payloadHash,
      ].join('\n');

      const scope = `${dateStamp}/auto/s3/aws4_request`;
      const stringToSign = [
        'AWS4-HMAC-SHA256',
        amzDate,
        scope,
        sha256Hex(canonicalRequest),
      ].join('\n');

      const signature = createHmac('sha256', signingKey(cfg.secretAccessKey, dateStamp))
        .update(stringToSign)
        .digest('hex');

      const reqHeaders: Record<string, string> = {
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
      };
      if (options?.contentType) reqHeaders['Content-Type'] = options.contentType;
      if (options?.cacheControl) reqHeaders['Cache-Control'] = options.cacheControl;
      if (options?.range) reqHeaders['Range'] = options.range;
      if (options?.extraHeaders) {
        for (const [hk, hv] of Object.entries(options.extraHeaders)) {
          reqHeaders[hk] = hv;
        }
      }

      const fullUrl = `https://${host}${canonicalUri}${canonicalQuery ? `?${canonicalQuery}` : ''}`;
      const res = await fetch(fullUrl, {
        method,
        headers: reqHeaders,
        body: body ? new Uint8Array(body) : undefined,
        cache: 'no-store',
      });
      if (!isRetryableStatus(res.status) || attempt === maxRetries) {
        return res;
      }
      await sleep(250 * Math.pow(2, attempt));
    } catch (err) {
      lastError = err;
      if (attempt === maxRetries) throw err;
      await sleep(250 * Math.pow(2, attempt));
    }
  }
  throw lastError instanceof Error ? lastError : new HttpError(502, 'Không thể kết nối tới Cloudflare R2.');
}

export function r2PresignUrl(
  method: 'GET' | 'PUT',
  key: string,
  expiresSeconds = 300,
  extraQuery?: Record<string, string>
): string {
  const cfg = requireR2();
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = encodeKeyPath(cfg.bucket, key);
  const { amzDate, dateStamp } = amzTimestamps();
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const expires = Math.max(60, Math.min(3600, Math.round(expiresSeconds)));

  const queryParams: [string, string][] = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${cfg.accessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', 'host'],
    ...Object.entries(extraQuery || {}),
  ];
  // AWS SigV4 requires strict UTF-8 code-point (ASCII byte) ordering, NOT localeCompare!
  queryParams.sort((a, b) =>
    a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0
  );
  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeRFC3986(k)}=${encodeRFC3986(v)}`)
    .join('&');

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signature = createHmac('sha256', signingKey(cfg.secretAccessKey, dateStamp))
    .update(stringToSign)
    .digest('hex');

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

export async function r2PutObject(
  key: string,
  body: Buffer | Uint8Array,
  contentType: string,
  options?: { cacheControl?: string; contentEncoding?: string }
): Promise<{ sha256: string; etag?: string; size: number }> {
  const sha256 = sha256Hex(body);
  const res = await r2SignedFetch('PUT', key, {
    body,
    contentType,
    cacheControl: options?.cacheControl,
    extraHeaders: options?.contentEncoding ? { 'Content-Encoding': options.contentEncoding } : undefined,
  });
  if (!res.ok) {
    throw new HttpError(502, `Không thể lưu tệp vào Cloudflare R2 (HTTP ${res.status}).`);
  }
  const etag = res.headers.get('etag')?.replace(/"/g, '') || undefined;
  return { sha256, etag, size: body.byteLength };
}

export async function r2HeadObject(key: string): Promise<R2ObjectHead> {
  const res = await r2SignedFetch('HEAD', key);
  if (res.status === 404) {
    throw new HttpError(404, 'Tệp chưa tồn tại trên Cloudflare R2.');
  }
  if (!res.ok) {
    throw new HttpError(502, `Không thể kiểm tra tệp trên Cloudflare R2 (HTTP ${res.status}).`);
  }
  const size = Number(res.headers.get('content-length') || '0');
  const contentType = (res.headers.get('content-type') || 'application/octet-stream')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return {
    size,
    contentType,
    etag: res.headers.get('etag')?.replace(/"/g, '') || undefined,
    lastModified: res.headers.get('last-modified') || undefined,
    acceptRanges: res.headers.get('accept-ranges') || 'bytes',
  };
}

export async function r2Exists(key: string): Promise<boolean> {
  const res = await r2SignedFetch('HEAD', key, { retries: 1 });
  return res.ok;
}

export async function r2GetObject(key: string, options?: { range?: string }): Promise<Response | null> {
  const res = await r2SignedFetch('GET', key, { range: options?.range });
  if ((res.status !== 200 && res.status !== 206) || !res.body) return null;
  return res;
}

function encodeXmlEntities(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function r2DeleteObjects(keys: string[]): Promise<number> {
  if (!keys.length) return 0;
  let deleted = 0;
  // Use native S3/R2 batch POST ?delete (up to 500 keys in 1 single subrequest, ~1ms CPU!)
  for (let i = 0; i < keys.length; i += 500) {
    const chunk = keys.slice(i, i + 500);
    const bodyXml =
      '<?xml version="1.0" encoding="UTF-8"?><Delete><Quiet>true</Quiet>' +
      chunk.map((k) => `<Object><Key>${encodeXmlEntities(k.replace(/^\/+/, ''))}</Key></Object>`).join('') +
      '</Delete>';
    const bodyBuf = Buffer.from(bodyXml, 'utf8');
    const contentMd5 = createHash('md5').update(bodyBuf).digest('base64');
    const res = await r2SignedFetch('POST', '', {
      query: { delete: '' },
      body: bodyBuf,
      contentType: 'application/xml',
      extraHeaders: { 'Content-MD5': contentMd5 },
      retries: 2,
    });
    if (res.ok) {
      const xml = await res.text();
      const errCount = (xml.match(/<Error>/g) || []).length;
      deleted += Math.max(0, chunk.length - errCount);
    } else {
      // Safe fallback for tiny chunks if batch delete ever rejected
      for (const k of chunk.slice(0, 10)) {
        const r = await r2SignedFetch('DELETE', k);
        if (r.ok || r.status === 204 || r.status === 404) deleted += 1;
      }
    }
  }
  return deleted;
}

export interface R2ListedObject {
  key: string;
  size: number;
  storageClass: string;
}

function decodeXmlEntities(s: string): string {
  return s.indexOf('&') === -1
    ? s
    : s
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
}

function tagBetween(xml: string, openTag: string, closeTag: string, from: number, limit: number): string {
  const s = xml.indexOf(openTag, from);
  if (s === -1 || s >= limit) return '';
  const start = s + openTag.length;
  const e = xml.indexOf(closeTag, start);
  if (e === -1 || e > limit) return '';
  return xml.slice(start, e);
}

export async function r2ListAllObjects(maxPages = 20): Promise<R2ListedObject[]> {
  const items: R2ListedObject[] = [];
  let token = '';
  for (let page = 0; page < maxPages; page++) {
    const query: Record<string, string> = { 'list-type': '2', 'max-keys': '1000' };
    if (token) query['continuation-token'] = token;
    const res = await r2SignedFetch('GET', '', { query });
    if (!res.ok) throw new HttpError(502, `R2 ListObjectsV2 failed (HTTP ${res.status}).`);
    const xml = await res.text();
    // Ultra-fast indexOf scanner (~10x less CPU than regex matchAll on Cloudflare Workers Free!)
    let pos = 0;
    while (true) {
      const cStart = xml.indexOf('<Contents>', pos);
      if (cStart === -1) break;
      const cEnd = xml.indexOf('</Contents>', cStart + 10);
      if (cEnd === -1) break;
      const rawKey = tagBetween(xml, '<Key>', '</Key>', cStart + 10, cEnd).trim();
      if (rawKey) {
        const sizeStr = tagBetween(xml, '<Size>', '</Size>', cStart + 10, cEnd);
        const sc = tagBetween(xml, '<StorageClass>', '</StorageClass>', cStart + 10, cEnd).trim() || 'STANDARD';
        items.push({ key: decodeXmlEntities(rawKey), size: Number(sizeStr) || 0, storageClass: sc });
      }
      pos = cEnd + 11;
    }
    const truncated = xml.indexOf('<IsTruncated>true</IsTruncated>') !== -1;
    const next = decodeXmlEntities(tagBetween(xml, '<NextContinuationToken>', '</NextContinuationToken>', 0, xml.length).trim());
    if (!truncated || !next) break;
    token = next;
  }
  return items;
}

export async function r2CopyToStandard(key: string): Promise<boolean> {
  const cfg = requireR2();
  const cleanKey = key.replace(/^\/+/, '');
  const encodedSrc = encodeKeyPath(cfg.bucket, cleanKey);
  const res = await r2SignedFetch('PUT', cleanKey, {
    extraHeaders: {
      'x-amz-copy-source': encodedSrc,
      'x-amz-storage-class': 'STANDARD',
      'x-amz-metadata-directive': 'COPY',
    },
    retries: 2,
  });
  return res.ok;
}
