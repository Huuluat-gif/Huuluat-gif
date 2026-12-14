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
  provider: 'Google' | 'Gemini' | 'MyMemory';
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
  for (const client of ['gtx', 'dict-chrome-ex'] as const) {
    const url = new URL('https://translate.googleapis.com/translate_a/single');
    url.searchParams.set('client', client);
    url.searchParams.set('sl', query.source);
    url.searchParams.set('tl', query.target);
    url.searchParams.set('dt', 't');
    url.searchParams.set('q', query.text);
    try {
      const response = await fetcher(url.toString(), {
        signal: AbortSignal.timeout(3500),
        redirect: 'follow',
        headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' },
      });
      if (!response.ok) continue;
      const body = (await response.json().catch(() => null)) as unknown;
      const sentences = Array.isArray(body)
        ? body[0]
        : object(body)?.sentences;
      if (!Array.isArray(sentences)) continue;
      const segments: string[] = [];
      for (const part of sentences) {
        if (Array.isArray(part) && typeof part[0] === 'string') segments.push(part[0]);
        else if (object(part) && typeof object(part)?.trans === 'string') segments.push(String(object(part)?.trans));
      }
      const translation = plainProviderText(segments.join(''));
      const rawDetected = Array.isArray(body) ? body[2] : object(body)?.src;
      const detected = typeof rawDetected === 'string' && rawDetected.length <= 10 ? rawDetected : query.source;
      if (translation) return { translation, detectedSource: detected };
    } catch {
      continue;
    }
  }
  return null;
}

const LANG_NAMES: Record<string, string> = {
  auto: 'auto-detected language',
  en: 'English',
  vi: 'Vietnamese',
  fr: 'French',
  de: 'German',
  es: 'Spanish',
  it: 'Italian',
  pt: 'Portuguese',
  ja: 'Japanese',
  ko: 'Korean',
  zh: 'Chinese',
  ru: 'Russian',
};

async function translateFromGemini(
  query: TranslationQuery,
  wantIpa: boolean,
  fetcher: typeof fetch
): Promise<{ translation: string; detectedSource: string; ipa: string } | null> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  const targetName = LANG_NAMES[query.target] || query.target;
  const sourceHint = query.source === 'auto' ? 'auto-detect the source language' : `source language is ${LANG_NAMES[query.source] || query.source}`;
  const prompt =
    `Translate the following text into natural, accurate ${targetName} (${sourceHint}). ` +
    `Return ONLY a valid JSON object with keys: "translation" (string), "sourceLang" (2-letter ISO code like "en","vi","fr"), ` +
    `"ipa" (string: ${wantIpa ? 'standard US/UK IPA in /.../ for the input English word or short phrase' : 'empty string ""'}). ` +
    `Text:\n${query.text}`;

  for (const model of ['gemini-2.5-flash-lite', 'gemini-2.0-flash'] as const) {
    try {
      const res = await fetcher(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(7500),
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 1024,
              responseMimeType: 'application/json',
            },
          }),
        }
      );
      if (!res.ok) continue;
      const data = (await res.json().catch(() => null)) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      } | null;
      const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!raw) continue;
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = object(JSON.parse(raw));
      } catch {
        const m = raw.match(/\{[\s\S]*\}/);
        if (m) {
          try { parsed = object(JSON.parse(m[0])); } catch { parsed = null; }
        }
      }
      if (!parsed) continue;
      const translation = plainProviderText(parsed.translation);
      if (!translation) continue;
      const srcRaw = plainProviderText(parsed.sourceLang, 10).toLowerCase();
      const detectedSource = /^[a-z]{2,3}$/.test(srcRaw) ? srcRaw : query.source === 'auto' ? 'en' : query.source;
      const ipa = wantIpa ? plainProviderText(parsed.ipa, 160) : '';
      return { translation, detectedSource, ipa };
    } catch {
      continue;
    }
  }
  return null;
}

async function translateFromMyMemory(query: TranslationQuery, fetcher: typeof fetch): Promise<string> {
  const src = query.source === 'auto' ? (query.target === 'vi' ? 'en' : 'vi') : query.source;
  const textForMm = query.text.slice(0, 450);
  const url = new URL('https://api.mymemory.translated.net/get');
  url.searchParams.set('q', textForMm);
  url.searchParams.set('langpair', `${src}|${query.target}`);
  url.searchParams.set('de', 'support@lowflibray.com');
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

  const [googleRes, dictIpa] = await Promise.all([
    translateFromGoogle(query, fetcher),
    singleEnglishWord ? englishIPA(query.text, fetcher) : Promise.resolve(''),
  ]);

  let translation = '';
  let resolvedSource: string = query.source;
  let provider: 'Google' | 'Gemini' | 'MyMemory' = 'Google';
  let ipa = dictIpa;

  if (googleRes) {
    translation = googleRes.translation;
    resolvedSource = googleRes.detectedSource || query.source;
  } else {
    const geminiRes = await translateFromGemini(query, singleEnglishWord && !ipa, fetcher);
    if (geminiRes) {
      provider = 'Gemini';
      translation = geminiRes.translation;
      resolvedSource = geminiRes.detectedSource || query.source;
      if (!ipa && geminiRes.ipa) ipa = geminiRes.ipa;
    } else {
      provider = 'MyMemory';
      translation = await translateFromMyMemory(query, fetcher);
      resolvedSource = query.source === 'auto' ? (query.target === 'vi' ? 'en' : 'vi') : query.source;
    }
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
