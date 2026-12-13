import { z } from 'zod';
import { HttpError } from '@/lib/api';
import { bundledEnglishIPA, normalizePronunciationWord } from './pronunciation';

export const translationLanguages = ['en', 'fr', 'de', 'es', 'it', 'pt', 'ja', 'ko', 'zh', 'ru', 'vi'] as const;
const targetLangEnum = z.enum(translationLanguages);
const sourceLangEnum = z.enum(['auto', ...translationLanguages]);

export const translationQuerySchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'Hãy chọn từ hoặc đoạn cần dịch.')
      .refine((value) => Array.from(value).length <= 1500, 'Hãy chọn đoạn ngắn tối đa 1.500 ký tự.'),
    source: sourceLangEnum.default('auto'),
    target: targetLangEnum.default('vi'),
  })
  .strict()
  .refine((value) => value.source === 'auto' || value.source !== value.target, {
    message: 'Hãy chọn hai ngôn ngữ khác nhau.',
    path: ['target'],
  });

export type TranslationQuery = z.infer<typeof translationQuerySchema>;
export type TranslationResult = {
  text: string;
  translation: string;
  ipa: string;
  sourceLang: string;
  targetLang: TranslationQuery['target'];
  provider: 'Google' | 'MyMemory';
  warnings: string[];
};

/** Provider strings remain plain text. Clients must still use textContent or escaping. */
export function plainProviderText(value: unknown, maximum = 4000): string {
  if (typeof value !== 'string') return '';
  let result = value.slice(0, 20000);
  const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  for (let pass = 0; pass < 3; pass++) {
    result = result.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, name: string) => {
      const key = name.toLowerCase();
      if (!key.startsWith('#')) return entities[key] ?? whole;
      const code = key.startsWith('#x') ? Number.parseInt(key.slice(2), 16) : Number.parseInt(key.slice(1), 10);
      return Number.isInteger(code) && code >= 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : '';
    });
  }
  return result
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maximum);
}

async function jsonFromFixedProvider(url: URL, fetcher: typeof fetch): Promise<{ response: Response; body: unknown }> {
  // Note: Cloudflare Workers (workerd) rejects `cache: 'no-store'` on outbound fetch(), so omit `cache`.
  const response = await fetcher(url.toString(), {
    signal: AbortSignal.timeout(8000),
    redirect: 'follow',
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
  });
  if (Number(response.headers.get('content-length') || 0) > 256 * 1024) throw new Error('Provider response too large');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty provider response');
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const next = await reader.read();
    if (next.done) break;
    bytes += next.value.byteLength;
    if (bytes > 256 * 1024) {
      await reader.cancel();
      throw new Error('Provider response too large');
    }
    chunks.push(next.value);
  }
  const merged = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(merged));
  } catch {
    body = null;
  }
  return { response, body };
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

async function translateFromGoogle(
  query: TranslationQuery,
  fetcher: typeof fetch
): Promise<{ translation: string; detectedSource: string } | null> {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', query.source);
  url.searchParams.set('tl', query.target);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', query.text);
  try {
    const { response, body } = await jsonFromFixedProvider(url, fetcher);
    if (!response.ok || !Array.isArray(body) || !Array.isArray(body[0])) return null;
    const segments: string[] = [];
    for (const part of body[0]) {
      if (Array.isArray(part) && typeof part[0] === 'string') segments.push(part[0]);
    }
    const translation = plainProviderText(segments.join(''));
    const detected = typeof body[2] === 'string' && body[2].length <= 10 ? body[2] : query.source;
    if (!translation) return null;
    return { translation, detectedSource: detected };
  } catch {
    return null;
  }
}

async function translateFromMyMemory(query: TranslationQuery, fetcher: typeof fetch): Promise<string> {
  const src = query.source === 'auto' ? (query.target === 'vi' ? 'en' : 'vi') : query.source;
  const textForMm = query.text.slice(0, 450);
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', textForMm);
  url.searchParams.set('langpair', `${src}|${query.target}`);
  let upstream: { response: Response; body: unknown };
  try {
    upstream = await jsonFromFixedProvider(url, fetcher);
  } catch {
    throw new HttpError(502, 'Chưa kết nối được dịch vụ dịch. Vui lòng thử lại sau.', 'TRANSLATION_UNAVAILABLE');
  }
  const payload = object(upstream.body);
  const status = Number(payload?.responseStatus);
  const translated = plainProviderText(object(payload?.responseData)?.translatedText);
  if (!upstream.response.ok || status !== 200 || !translated) {
    throw new HttpError(502, 'Dịch vụ chưa trả về bản dịch hợp lệ. Hãy thử lại sau.', 'TRANSLATION_UNAVAILABLE');
  }
  return translated;
}

async function englishIPA(word: string, fetcher: typeof fetch): Promise<string> {
  const bundled = await bundledEnglishIPA(word);
  if (bundled) return bundled;
  const normalized = normalizePronunciationWord(word);
  if (!normalized) return '';
  const url = new URL(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(normalized)}`);
  try {
    const { response, body } = await jsonFromFixedProvider(url, fetcher);
    if (!response.ok || !Array.isArray(body)) return '';
    for (const item of body.slice(0, 12)) {
      const entry = object(item);
      if (!entry) continue;
      const direct = plainProviderText(entry.phonetic, 161);
      if (direct && direct.length <= 160) return direct;
      if (Array.isArray(entry.phonetics)) {
        for (const variant of entry.phonetics.slice(0, 12)) {
          const ipa = plainProviderText(object(variant)?.text, 161);
          if (ipa && ipa.length <= 160) return ipa;
        }
      }
    }
  } catch {
    /* Translation can succeed when phonetics are unavailable. */
  }
  return '';
}

export async function lookupTranslation(input: unknown, fetcher: typeof fetch = fetch): Promise<TranslationResult> {
  const query = translationQuerySchema.parse(input);
  const singleEnglishWord =
    (query.source === 'en' || query.source === 'auto') &&
    /^[a-z]+(?:['’-][a-z]+)*$/i.test(query.text) &&
    query.text.length <= 80;

  const [googleRes, ipa] = await Promise.all([
    translateFromGoogle(query, fetcher),
    singleEnglishWord ? englishIPA(query.text, fetcher) : Promise.resolve(''),
  ]);

  let translation = '';
  let resolvedSource: string = query.source;
  let provider: 'Google' | 'MyMemory' = 'Google';

  if (googleRes) {
    translation = googleRes.translation;
    resolvedSource = googleRes.detectedSource || query.source;
  } else {
    provider = 'MyMemory';
    translation = await translateFromMyMemory(query, fetcher);
    resolvedSource = query.source === 'auto' ? (query.target === 'vi' ? 'en' : 'vi') : query.source;
  }

  const warnings: string[] = [];
  if (singleEnglishWord && !ipa) warnings.push('Chưa tìm thấy IPA của từ này trong từ điển.');
  return {
    text: query.text,
    translation,
    ipa,
    sourceLang: resolvedSource,
    targetLang: query.target,
    provider,
    warnings,
  };
}
