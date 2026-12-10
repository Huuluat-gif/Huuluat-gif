import { route, HttpError } from '@/lib/api';

export const dynamic = 'force-dynamic';

interface PodcastPersona {
  id: string;
  name: string;
  geminiVoice: string;
  geminiStyle: string;
  fptVoice: string;
  fptSpeed: string;
  elevenVoiceId: string;
}

const PODCAST_PERSONAS: Record<string, PodcastPersona> = {
  'minh-quan': {
    id: 'minh-quan',
    name: 'Minh Quân',
    geminiVoice: 'Charon',
    geminiStyle:
      'Đọc bằng giọng nam Việt Nam trầm ấm, truyền cảm, có nhịp điệu kể chuyện cuốn hút như kênh podcast review truyện và tiểu thuyết (nhấn nhá tự nhiên, ngắt nghỉ có hơi thở theo dấu câu, không đọc đều đều như máy)',
    fptVoice: 'leminh',
    fptSpeed: '0',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_MINH_QUAN || 'pNInz6obpgDQGcFmaJgB',
  },
  'thao-vy': {
    id: 'thao-vy',
    name: 'Thảo Vy',
    geminiVoice: 'Aoede',
    geminiStyle:
      'Đọc bằng giọng nữ Việt Nam dịu dàng, ấm áp, ngọt ngào như host podcast tâm sự và sách chữa lành, nhả chữ tròn vành rõ chữ, có khoảng lặng tinh tế',
    fptVoice: 'banmai',
    fptSpeed: '-0.5',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_THAO_VY || 'EXAVITQu4vr4xnSDxMaL',
  },
  'bao-nam': {
    id: 'bao-nam',
    name: 'Bảo Nam',
    geminiVoice: 'Fenrir',
    geminiStyle:
      'Đọc bằng giọng nam Việt Nam hào sảng, nội lực, giàu kịch tính như kể truyện tiên hiệp và tiểu thuyết sử thi, lên xuống ngữ điệu rõ ràng ở cao trào',
    fptVoice: 'minhquang',
    fptSpeed: '0.5',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_BAO_NAM || 'VR6AewLTigWG4xSOukaG',
  },
  'an-nhien': {
    id: 'an-nhien',
    name: 'An Nhiên',
    geminiVoice: 'Leda',
    geminiStyle:
      'Đọc bằng giọng nữ Việt Nam thật nhẹ nhàng, chậm rãi, thư thái và bình yên như đọc sách trước giờ đi ngủ, có nhịp thở êm dịu',
    fptVoice: 'linhsan',
    fptSpeed: '-1',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_AN_NHIEN || 'MF3mGyEYCl7XYWbV9V6O',
  },
  'ha-my': {
    id: 'ha-my',
    name: 'Hà My',
    geminiVoice: 'Kore',
    geminiStyle:
      'Đọc bằng giọng nữ Việt Nam trong trẻo, giàu cảm xúc, nhịp điệu tự nhiên như sách nói chuyên nghiệp',
    fptVoice: 'banmai',
    fptSpeed: '0',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_THAO_VY || 'EXAVITQu4vr4xnSDxMaL',
  },
  'minh-khoi': {
    id: 'minh-khoi',
    name: 'Minh Khôi',
    geminiVoice: 'Orus',
    geminiStyle:
      'Đọc bằng giọng nam Việt Nam điềm tĩnh, sâu sắc, mạch lạc, phù hợp sách kinh tế và tư duy',
    fptVoice: 'leminh',
    fptSpeed: '0',
    elevenVoiceId: process.env.ELEVENLABS_VOICE_MINH_QUAN || 'pNInz6obpgDQGcFmaJgB',
  },
};

function activeProvider(): 'gemini' | 'elevenlabs' | 'fpt' | 'browser' {
  if ((process.env.GEMINI_API_KEY || '').trim()) return 'gemini';
  if ((process.env.ELEVENLABS_API_KEY || '').trim()) return 'elevenlabs';
  if ((process.env.FPT_AI_API_KEY || '').trim()) return 'fpt';
  return 'browser';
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
    : ['gemini-2.5-flash-preview-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts', 'gemini-2.5-flash-tts'];
  const prompt = lang.startsWith('en')
    ? `Read the following literary excerpt in a warm, natural audiobook podcast voice with expressive cadence and gentle pauses:\n\n${text}`
    : `${persona.geminiStyle}. Chỉ đọc đúng nội dung đoạn văn sau, không thêm lời mở đầu hay bình luận:\n\n${text}`;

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

  // Since May 2026, Google AI Studio keys also start with "AQ." (authorization keys
  // bound to generativelanguage.googleapis.com), so ALWAYS call AI Studio first
  // via x-goog-api-key, and only fall back to Vertex Express if AI Studio rejects auth.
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
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body,
      });
      if (!res.ok) {
        lastStatus = res.status;
        lastDetail = (await res.text().catch(() => '')).slice(0, 220);
        if (res.status === 404 || res.status === 429) continue;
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
  });
  if (!res.ok) throw new HttpError(502, `FPT.AI TTS lỗi (${res.status}).`);
  const data = (await res.json()) as { async?: string };
  if (!data.async) throw new HttpError(502, 'FPT.AI chưa trả liên kết âm thanh.');
  for (let i = 0; i < 6; i++) {
    const audioRes = await fetch(data.async);
    if (audioRes.ok) {
      return { bytes: new Uint8Array(await audioRes.arrayBuffer()), contentType: 'audio/mpeg' };
    }
    await new Promise((r) => setTimeout(r, 450));
  }
  throw new HttpError(504, 'FPT.AI tạo âm thanh quá thời gian chờ.');
}

export const GET = route(async () => {
  const provider = activeProvider();
  return Response.json(
    {
      available: provider !== 'browser',
      provider,
      voices: Object.values(PODCAST_PERSONAS).map((p) => ({ id: p.id, name: p.name })),
    },
    {
      headers: {
        'Cache-Control': 'public, max-age=60, s-maxage=300',
      },
    }
  );
});

async function ttsEdgeCacheKey(provider: string, personaId: string, lang: string, text: string): Promise<Request> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${provider}|${personaId}|${lang}|${text}`));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return new Request(`https://tts-cache.lowflibray.com/v1/${encodeURIComponent(personaId)}/${hex}.wav`, { method: 'GET' });
}

export const POST = route(async (request) => {
  const provider = activeProvider();
  if (provider === 'browser') {
    throw new HttpError(503, 'Chưa gắn API key giọng AI Podcast (GEMINI_API_KEY / ELEVENLABS_API_KEY / FPT_AI_API_KEY).', 'TTS_UNCONFIGURED');
  }

  const body = (await request.json().catch(() => ({}))) as {
    text?: unknown;
    persona?: unknown;
    language?: unknown;
  };
  const text = String(body.text || '').replace(/\s+/g, ' ').trim();
  if (!text) throw new HttpError(400, 'Thiếu nội dung văn bản cần đọc.');
  if (text.length > 750) throw new HttpError(400, 'Đoạn văn bản vượt quá giới hạn 750 ký tự mỗi nhịp.');

  const personaId = String(body.persona || 'minh-quan');
  const persona = PODCAST_PERSONAS[personaId] || PODCAST_PERSONAS['minh-quan'];
  const lang = String(body.language || 'vi-VN').toLowerCase();

  // Shared Cloudflare Edge Cache: 2nd reader hears the same passage in <80ms with 0 AI quota!
  const edgeCache = (globalThis as unknown as { caches?: { default?: Cache } }).caches?.default;
  const cacheReq = edgeCache ? await ttsEdgeCacheKey(provider, persona.id, lang, text) : null;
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

  let out: { bytes: Uint8Array; contentType: string };
  if (provider === 'gemini') out = await synthesizeGemini(text, persona, lang);
  else if (provider === 'elevenlabs') out = await synthesizeElevenLabs(text, persona);
  else out = await synthesizeFpt(text, persona);

  const response = new Response(out.bytes.buffer as ArrayBuffer, {
    status: 200,
    headers: {
      'Content-Type': out.contentType,
      'Cache-Control': 'public, max-age=604800, s-maxage=604800',
      'X-Lowf-TTS-Provider': provider,
      'X-Lowf-TTS-Cache': 'MISS',
    },
  });

  if (edgeCache && cacheReq && out.bytes.byteLength > 512) {
    edgeCache.put(cacheReq, response.clone()).catch(() => {});
  }
  return response;
});
