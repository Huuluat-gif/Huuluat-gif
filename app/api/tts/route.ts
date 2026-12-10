import { route, HttpError } from '@/lib/api';

export const dynamic = 'force-dynamic';

interface PodcastPersona {
  id: string;
  name: string;
  geminiVoice: string;
  geminiStyle: string;
  azureVoiceVi: string;
  azureVoiceEn: string;
  azureRate: string;
  azurePitch: string;
  googleVoiceVi: string;
  googleVoiceEn: string;
  googleRate: number;
  googlePitch: number;
  fptVoice: string;
  fptSpeed: string;
  elevenVoiceId: string;
}

const PODCAST_PERSONAS: Record<string, PodcastPersona> = {
  'minh-quan': {
    id: 'minh-quan',
    name: 'Minh Quân',
    geminiVoice: 'Charon',
    geminiStyle: 'Read aloud warmly and expressively like a Vietnamese storytelling podcast host',
    azureVoiceVi: 'vi-VN-NamMinhNeural',
    azureVoiceEn: 'en-US-AndrewMultilingualNeural',
    azureRate: '-2%',
    azurePitch: '-2%',
    googleVoiceVi: 'vi-VN-Neural2-D',
    googleVoiceEn: 'en-US-Neural2-D',
    googleRate: 0.98,
    googlePitch: -1.0,
    fptVoice: 'leminh',
    fptSpeed: '0',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_MINH_QUAN || 'pNInz6obpgDQGcFmaJgB',
  },
  'thao-vy': {
    id: 'thao-vy',
    name: 'Thảo Vy',
    geminiVoice: 'Aoede',
    geminiStyle: 'Read aloud gently and warmly like a soothing Vietnamese healing-book podcast host',
    azureVoiceVi: 'vi-VN-HoaiMyNeural',
    azureVoiceEn: 'en-US-AvaMultilingualNeural',
    azureRate: '-5%',
    azurePitch: '-1%',
    googleVoiceVi: 'vi-VN-Neural2-A',
    googleVoiceEn: 'en-US-Neural2-F',
    googleRate: 0.94,
    googlePitch: 0.0,
    fptVoice: 'banmai',
    fptSpeed: '-0.5',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_THAO_VY || 'EXAVITQu4vr4xnSDxMaL',
  },
  'bao-nam': {
    id: 'bao-nam',
    name: 'Bảo Nam',
    geminiVoice: 'Fenrir',
    geminiStyle: 'Read aloud with rich dramatic emotion like an epic Vietnamese audiobook narrator',
    azureVoiceVi: 'vi-VN-NamMinhNeural',
    azureVoiceEn: 'en-US-BrianMultilingualNeural',
    azureRate: '+2%',
    azurePitch: '-4%',
    googleVoiceVi: 'vi-VN-Neural2-D',
    googleVoiceEn: 'en-US-Neural2-J',
    googleRate: 1.03,
    googlePitch: -2.0,
    fptVoice: 'minhquang',
    fptSpeed: '0.5',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_BAO_NAM || 'VR6AewLTigWG4xSOukaG',
  },
  'an-nhien': {
    id: 'an-nhien',
    name: 'An Nhiên',
    geminiVoice: 'Leda',
    geminiStyle: 'Read aloud softly, calmly, and unhurriedly like a peaceful bedtime Vietnamese audiobook',
    azureVoiceVi: 'vi-VN-HoaiMyNeural',
    azureVoiceEn: 'en-US-EmmaMultilingualNeural',
    azureRate: '-10%',
    azurePitch: '-3%',
    googleVoiceVi: 'vi-VN-Neural2-A',
    googleVoiceEn: 'en-US-Neural2-C',
    googleRate: 0.88,
    googlePitch: -1.5,
    fptVoice: 'linhsan',
    fptSpeed: '-1',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_AN_NHIEN || 'MF3mGyEYCl7XYWbV9V6O',
  },
  'ha-my': {
    id: 'ha-my',
    name: 'Hà My',
    geminiVoice: 'Kore',
    geminiStyle: 'Read aloud clearly and expressively like a professional Vietnamese audiobook narrator',
    azureVoiceVi: 'vi-VN-HoaiMyNeural',
    azureVoiceEn: 'en-US-JennyNeural',
    azureRate: '0%',
    azurePitch: '+2%',
    googleVoiceVi: 'vi-VN-Neural2-A',
    googleVoiceEn: 'en-US-Neural2-E',
    googleRate: 0.99,
    googlePitch: 1.0,
    fptVoice: 'banmai',
    fptSpeed: '0',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_THAO_VY || 'EXAVITQu4vr4xnSDxMaL',
  },
  'minh-khoi': {
    id: 'minh-khoi',
    name: 'Minh Khôi',
    geminiVoice: 'Orus',
    geminiStyle: 'Read aloud thoughtfully and steadily like a Vietnamese non-fiction podcast narrator',
    azureVoiceVi: 'vi-VN-NamMinhNeural',
    azureVoiceEn: 'en-US-GuyNeural',
    azureRate: '-3%',
    azurePitch: '-3%',
    googleVoiceVi: 'vi-VN-Neural2-D',
    googleVoiceEn: 'en-US-Neural2-A',
    googleRate: 0.96,
    googlePitch: -1.5,
    fptVoice: 'leminh',
    fptSpeed: '0',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_MINH_QUAN || 'pNInz6obpgDQGcFmaJgB',
  },
};

type TtsProvider = 'azure' | 'google' | 'fpt' | 'gemini' | 'elevenlabs';

function configuredProviders(): TtsProvider[] {
  const list: TtsProvider[] = [];
  if ((process.env.AZURE_SPEECH_KEY || '').trim()) list.push('azure');
  if ((process.env.GOOGLE_TTS_API_KEY || '').trim()) list.push('google');
  if ((process.env.FPT_AI_API_KEY || '').trim()) list.push('fpt');
  if ((process.env.GEMINI_API_KEY || '').trim()) list.push('gemini');
  if ((process.env.ELEVENLABS_API_KEY || '').trim()) list.push('elevenlabs');
  return list;
}

function sanitizeTtsText(raw: string): string {
  return String(raw || '')
    .replace(/\bhttps?:\/\/\S+/gi, ' ')
    .replace(/\bwww\.\S+/gi, ' ')
    .replace(/(?:^|\s)\d{1,4}\s*\|\s*(?=\S)/g, ' ')
    .replace(/\.{3,}/g, ', ')
    .replace(/…{2,}/g, '… ')
    .replace(/[_\-=~•·*]{3,}/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(ms)
    : undefined;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function synthesizeAzure(text: string, persona: PodcastPersona, lang: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  const apiKey = (process.env.AZURE_SPEECH_KEY || '').trim();
  const region = (process.env.AZURE_SPEECH_REGION || 'southeastasia').trim().toLowerCase();
  const isEn = lang.startsWith('en');
  const voiceName = isEn ? persona.azureVoiceEn : persona.azureVoiceVi;
  const xmlLang = isEn ? 'en-US' : 'vi-VN';
  // Insert gentle human breathing pauses on ellipsis / em-dash for podcast cadence
  const ssmlBody = escapeXml(text)
    .replace(/(\.\.\.|…)/g, '<break time="260ms"/>')
    .replace(/\s+[—–]\s+/g, '<break time="180ms"/> ');

  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${xmlLang}"><voice name="${voiceName}"><prosody rate="${persona.azureRate}" pitch="${persona.azurePitch}">${ssmlBody}</prosody></voice></speak>`;

  const res = await fetch(`https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': apiKey,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'LowfLibraryTTS/1.0',
    },
    body: ssml,
    signal: timeoutSignal(9000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 180);
    throw new HttpError(res.status === 429 ? 429 : 502, `Azure Neural TTS lỗi (${res.status}): ${detail || 'request failed'}`);
  }
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: 'audio/mpeg' };
}

async function synthesizeGoogle(text: string, persona: PodcastPersona, lang: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  const apiKey = (process.env.GOOGLE_TTS_API_KEY || '').trim();
  const isEn = lang.startsWith('en');
  const voiceName = isEn ? persona.googleVoiceEn : persona.googleVoiceVi;
  const languageCode = isEn ? 'en-US' : 'vi-VN';
  const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
    },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode, name: voiceName },
      audioConfig: {
        audioEncoding: 'MP3',
        speakingRate: persona.googleRate,
        pitch: persona.googlePitch,
      },
    }),
    signal: timeoutSignal(9000),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 180);
    throw new HttpError(res.status === 429 ? 429 : 502, `Google Cloud TTS lỗi (${res.status}): ${detail || 'request failed'}`);
  }
  const data = (await res.json()) as { audioContent?: string };
  if (!data.audioContent) throw new HttpError(502, 'Google Cloud TTS chưa trả về dữ liệu âm thanh.');
  return { bytes: base64ToBytes(data.audioContent), contentType: 'audio/mpeg' };
}

function pcm16ToWav(pcm: Uint8Array, sampleRate = 24000, channels = 1, bitsPerSample = 16): Uint8Array {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const wav = new Uint8Array(44 + pcm.byteLength);
  const view = new DataView(wav.buffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.byteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.byteLength, true);
  wav.set(pcm, 44);
  return wav;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function synthesizeGemini(text: string, persona: PodcastPersona, lang: string): Promise<{ bytes: Uint8Array; contentType: string }> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const models = process.env.GEMINI_TTS_MODEL
    ? [process.env.GEMINI_TTS_MODEL.trim()]
    : ['gemini-2.5-flash-preview-tts'];
  // Official Gemini TTS director format: short crisp style cue followed by colon so the model NEVER reads the prompt aloud.
  const prompt = lang.startsWith('en')
    ? `Read aloud warmly in natural audiobook podcast cadence: ${text}`
    : `${persona.geminiStyle}: ${text}`;

  const body = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: persona.geminiVoice },
        },
      },
    },
  });

  const bases = ['https://generativelanguage.googleapis.com/v1beta/models'];
  if (apiKey.startsWith('AQ.')) {
    bases.push('https://aiplatform.googleapis.com/v1/publishers/google/models');
  }

  let lastStatus = 502;
  let lastDetail = '';
  for (const base of bases) {
    let authRejected = false;
    for (const model of models) {
      const endpoint = `${base}/${encodeURIComponent(model)}:generateContent`;
      let res: Response;
      try {
        res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body,
          signal: timeoutSignal(8500),
        });
      } catch (err) {
        const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
        throw new HttpError(isTimeout ? 504 : 502, isTimeout ? 'Gemini TTS phản hồi quá chậm (>8.5s).' : 'Không kết nối được Gemini TTS.', isTimeout ? 'TTS_TIMEOUT' : 'TTS_UNAVAILABLE');
      }
      if (!res.ok) {
        lastStatus = res.status;
        lastDetail = (await res.text().catch(() => '')).slice(0, 220);
        if (res.status === 429) {
          throw new HttpError(429, 'Gemini TTS đang bận (giới hạn tần suất miễn phí), thử lại sau giây lát.', 'TTS_RATE_LIMITED');
        }
        if (res.status === 404) break;
        if (res.status === 401 || res.status === 403) {
          authRejected = true;
          break;
        }
        throw new HttpError(502, `Gemini TTS lỗi (${res.status}): ${lastDetail || 'request failed'}`);
      }
      const json = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ inlineData?: { mimeType?: string; data?: string } }> };
        }>;
      };
      const inline = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (!inline?.data) throw new HttpError(502, 'Gemini TTS chưa trả về dữ liệu âm thanh.');
      const rawBytes = base64ToBytes(inline.data);
      const mime = String(inline.mimeType || 'audio/L16;codec=pcm;rate=24000');
      if (/pcm|l16/i.test(mime)) {
        const rateMatch = mime.match(/rate=(\d+)/i);
        const rate = rateMatch ? Number(rateMatch[1]) : 24000;
        return { bytes: pcm16ToWav(rawBytes, rate), contentType: 'audio/wav' };
      }
      return { bytes: rawBytes, contentType: mime };
    }
    if (!authRejected) break;
  }
  throw new HttpError(502, `Gemini TTS lỗi (${lastStatus}): ${lastDetail || 'model unavailable'}`);
}

async function synthesizeElevenLabs(text: string, persona: PodcastPersona): Promise<{ bytes: Uint8Array; contentType: string }> {
  const apiKey = (process.env.ELEVENLABS_API_KEY || '').trim();
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(persona.elevenVoiceId)}`, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: { stability: 0.48, similarity_boost: 0.78, style: 0.35, use_speaker_boost: true },
    }),
    signal: timeoutSignal(9000),
  });
  if (!res.ok) throw new HttpError(502, `ElevenLabs TTS lỗi (${res.status}).`);
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: 'audio/mpeg' };
}

async function synthesizeFpt(text: string, persona: PodcastPersona): Promise<{ bytes: Uint8Array; contentType: string }> {
  const apiKey = (process.env.FPT_AI_API_KEY || '').trim();
  const res = await fetch('https://api.fpt.ai/hmi/tts/v5', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      voice: persona.fptVoice,
      speed: persona.fptSpeed,
      format: 'mp3',
    },
    body: text,
    signal: timeoutSignal(6000),
  });
  if (!res.ok) throw new HttpError(502, `FPT.AI TTS lỗi (${res.status}).`);
  const data = (await res.json()) as { async?: string };
  if (!data.async) throw new HttpError(502, 'FPT.AI chưa trả liên kết âm thanh.');
  for (let i = 0; i < 6; i++) {
    const audioRes = await fetch(data.async, { signal: timeoutSignal(3500) });
    if (audioRes.ok) {
      return { bytes: new Uint8Array(await audioRes.arrayBuffer()), contentType: 'audio/mpeg' };
    }
    await new Promise((r) => setTimeout(r, 450));
  }
  throw new HttpError(504, 'FPT.AI tạo âm thanh quá thời gian chờ.');
}

export const GET = route(async () => {
  const providers = configuredProviders();
  const provider = providers[0] || 'browser';
  return Response.json(
    {
      available: providers.length > 0,
      provider,
      providers,
      voices: Object.values(PODCAST_PERSONAS).map((p) => ({ id: p.id, name: p.name })),
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300',
      },
    }
  );
});

async function ttsEdgeCacheKey(origin: string, personaId: string, lang: string, text: string): Promise<Request> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`v3|${personaId}|${lang}|${text}`));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return new Request(`${origin}/__tts_cache/v3/${encodeURIComponent(personaId)}/${hex}.audio`, { method: 'GET' });
}

export const POST = route(async (request) => {
  const providers = configuredProviders();
  if (!providers.length) {
    throw new HttpError(503, 'Chưa gắn API key giọng AI Podcast (AZURE_SPEECH_KEY / FPT_AI_API_KEY / GEMINI_API_KEY).', 'TTS_UNCONFIGURED');
  }

  const body = (await request.json().catch(() => ({}))) as {
    text?: unknown;
    persona?: unknown;
    language?: unknown;
  };
  const text = sanitizeTtsText(String(body.text || ''));
  if (!text) throw new HttpError(400, 'Thiếu nội dung văn bản cần đọc.');
  if (text.length > 1400) throw new HttpError(400, 'Đoạn văn bản vượt quá giới hạn 1400 ký tự mỗi nhịp.');

  const personaId = String(body.persona || 'minh-quan');
  const persona = PODCAST_PERSONAS[personaId] || PODCAST_PERSONAS['minh-quan'];
  const lang = String(body.language || 'vi-VN').toLowerCase();

  // Shared Cloudflare Edge Cache on our own origin (awaited before return so Cloudflare persists it!)
  const origin = new URL(request.url).origin;
  const edgeCache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheReq = edgeCache ? await ttsEdgeCacheKey(origin, persona.id, lang, text) : null;
  if (edgeCache && cacheReq) {
    try {
      const hit = await edgeCache.match(cacheReq);
      if (hit) {
        const headers = new Headers(hit.headers);
        headers.set('X-Lowf-TTS-Cache', 'HIT');
        return new Response(hit.body, { status: 200, headers });
      }
    } catch {}
  }

  // Automatic Multi-Provider Failover: Azure Neural (500k/mo) -> Google Cloud Neural2 (1M/mo) -> FPT.AI (100k/mo) -> Gemini -> ElevenLabs
  // Skip FPT.AI for English text since FPT.AI is Vietnamese-specialized.
  const order = lang.startsWith('en') ? providers.filter((p) => p !== 'fpt') : providers;
  const effectiveOrder = order.length ? order : providers;

  let out: { bytes: Uint8Array; contentType: string } | null = null;
  let usedProvider: TtsProvider = effectiveOrder[0];
  let lastError: unknown = null;

  for (const prov of effectiveOrder) {
    try {
      if (prov === 'azure') out = await synthesizeAzure(text, persona, lang);
      else if (prov === 'google') out = await synthesizeGoogle(text, persona, lang);
      else if (prov === 'fpt') out = await synthesizeFpt(text, persona);
      else if (prov === 'gemini') out = await synthesizeGemini(text, persona, lang);
      else out = await synthesizeElevenLabs(text, persona);
      usedProvider = prov;
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!out) {
    if (lastError instanceof HttpError) throw lastError;
    throw new HttpError(502, 'Tất cả nguồn giọng AI Podcast hiện tạm bận, thử lại sau giây lát.', 'TTS_UNAVAILABLE');
  }

  const response = new Response(out.bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': out.contentType,
      'Cache-Control': 'public, max-age=604800, s-maxage=604800',
      'X-Lowf-TTS-Provider': usedProvider,
      'X-Lowf-TTS-Cache': 'MISS',
    },
  });

  if (edgeCache && cacheReq && out.bytes.byteLength > 512) {
    try { await edgeCache.put(cacheReq, response.clone()); } catch {}
  }
  return response;
});
