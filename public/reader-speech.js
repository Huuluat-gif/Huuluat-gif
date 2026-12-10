/* Lowf Podcast & Audiobook Voice Engine
   - Supports Studio AI Neural Podcast TTS via /api/tts (Gemini 2.5 Flash TTS / ElevenLabs / FPT.AI)
     with 1-chunk parallel lookahead prefetch & Cache API persistence.
   - Automatic graceful fallback to Rhythmic Browser Prosody (breath-phrased clause chunking,
     dialogue/question cadence contour & novelty-voice filtering) when no server TTS key is set. */
(() => {
  'use strict';
  const synth = window.speechSynthesis;
  const browserSupported = !!synth && typeof window.SpeechSynthesisUtterance === 'function';
  const panels = new Set();
  const instances = new WeakMap();
  const TTS_CACHE_NAME = 'lowf-tts-v2';

  const PERSONAS = [
    {
      id: 'minh-quan',
      name: 'Minh Quân',
      badge: 'Nam · Podcast Review',
      style: 'Trầm ấm, kể chuyện có nhịp điệu như kênh review truyện & podcast',
      gender: 'male',
      pitch: 0.96,
      rateMul: 1.0,
      pauseMul: 1.05,
      volume: 1,
      regions: ['vi-vn', 'en-us', 'en-gb'],
      hints: ['namminh', 'nam minh', 'christopher', 'guy', 'alex', 'daniel', 'an'],
      sampleVi: 'Giữa màn đêm tĩnh lặng, chàng thiếu niên khẽ mở cuốn cổ thư, từng dòng chữ như bừng sáng một hành trình mới.',
      sampleEn: 'In the stillness of the night, a single page opens the doorway to an unforgettable journey.'
    },
    {
      id: 'thao-vy',
      name: 'Thảo Vy',
      badge: 'Nữ · Podcast Chữa Lành',
      style: 'Dịu dàng, ấm áp, có hơi thở tự nhiên · hợp tản văn & tâm lý',
      gender: 'female',
      pitch: 1.02,
      rateMul: 0.94,
      pauseMul: 1.2,
      volume: 1,
      regions: ['vi-vn', 'en-us', 'en-gb'],
      hints: ['hoaimy', 'hoai my', 'linh', 'aria', 'samantha', 'ava', 'allison'],
      sampleVi: 'Giữa một ngày nhiều tiếng động, mời bạn chậm lại đôi chút, nhấp một ngụm trà ấm và lắng nghe trang sách này.',
      sampleEn: 'Take a quiet breath, turn the page, and let a warm story unfold at its own gentle pace.'
    },
    {
      id: 'bao-nam',
      name: 'Bảo Nam',
      badge: 'Nam · Kịch Tính',
      style: 'Nội lực, hào sảng, nhấn cao trào · hợp tiên hiệp & tiểu thuyết',
      gender: 'male',
      pitch: 0.94,
      rateMul: 1.03,
      pauseMul: 1.0,
      volume: 1,
      regions: ['vi-vn', 'en-gb', 'en-us'],
      hints: ['namminh', 'nam minh', 'ryan', 'eric', 'daniel', 'oliver', 'an'],
      sampleVi: 'Kiếm quang vừa lóe lên giữa tầng mây, cả thung lũng rung chuyển trước khí thế kinh người!',
      sampleEn: 'Thunder rolled across the ridge as the hero stepped forward into the storm.'
    },
    {
      id: 'an-nhien',
      name: 'An Nhiên',
      badge: 'Nữ · Đọc Đêm',
      style: 'Khẽ khàng, chậm rãi, thư thái · hợp nghe sách trước giờ ngủ',
      gender: 'female',
      pitch: 0.96,
      rateMul: 0.87,
      pauseMul: 1.32,
      volume: 0.92,
      regions: ['vi-vn', 'en-au', 'en-us'],
      hints: ['hoaimy', 'linh', 'moira', 'karen', 'tessa', 'samantha'],
      sampleVi: 'Hãy thả lỏng đôi vai, lắng nghe nhịp thở và để tâm trí nghỉ ngơi bên từng con chữ dịu êm.',
      sampleEn: 'Let the evening grow still, one soft sentence and one peaceful page at a time.'
    },
    {
      id: 'ha-my',
      name: 'Hà My',
      badge: 'Nữ · Sách Nói',
      style: 'Trong trẻo, giàu nhịp điệu · hợp truyện ngắn & văn học',
      gender: 'female',
      pitch: 1.06,
      rateMul: 0.97,
      pauseMul: 1.14,
      volume: 1,
      regions: ['vi-vn', 'en-gb', 'en-us'],
      hints: ['hoaimy', 'jenny', 'sonia', 'karen', 'serena', 'ava', 'linh'],
      sampleVi: 'Ngoài khung cửa sổ, cơn mưa đầu mùa vừa chạm nhẹ lên những tán lá xanh thẫm.',
      sampleEn: 'Beyond the garden gate, a new story was waiting in the morning light.'
    },
    {
      id: 'minh-khoi',
      name: 'Minh Khôi',
      badge: 'Nam · Sâu Sắc',
      style: 'Điềm tĩnh, mạch lạc · hợp sách kinh tế, tư duy & nghiên cứu',
      gender: 'male',
      pitch: 0.92,
      rateMul: 0.99,
      pauseMul: 1.06,
      volume: 1,
      regions: ['vi-vn', 'en-us', 'en-gb'],
      hints: ['namminh', 'christopher', 'roger', 'davis', 'alex', 'oliver'],
      sampleVi: 'Mỗi thói quen nhỏ được lặp lại kiên nhẫn đều mở ra một hành trình vững vàng.',
      sampleEn: 'Clear thinking begins when we pause long enough to ask the right question.'
    }
  ];

  const NOVELTY_VOICES = /\b(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|princess|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|espeak|eloquence|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

  let voices = [];
  let neuralStatus = { checked: false, available: false, provider: 'browser' };
  let generation = 0;
  let current = null;
  let audioEl = null;
  let currentBlobUrl = '';
  let audioPrefetch = new Map();
  let pauseTimer = null;
  let status = 'idle';
  let previewingId = '';
  let chunks = [];
  let index = 0;
  let settings = null;
  let activeElements = [];
  let activePanel = null;
  let autoTurning = false;
  let autoSkipCount = 0;
  let message = 'Chọn một giọng Podcast kể chuyện rồi bấm Nghe chương này.';

  let prefs = { persona: 'minh-quan', rate: 1, voiceURI: '', duckAmbient: true, autoTurn: true };
  try {
    const saved = JSON.parse(localStorage.getItem('lowf.reader.speech') || '{}');
    if (PERSONAS.some(p => p.id === saved.persona)) prefs.persona = saved.persona;
    else if (saved.gender === 'female') prefs.persona = 'thao-vy';
    if (Number.isFinite(saved.rate)) prefs.rate = Math.max(0.75, Math.min(1.45, Number(saved.rate)));
    if (typeof saved.voiceURI === 'string') prefs.voiceURI = saved.voiceURI;
    if (typeof saved.duckAmbient === 'boolean') prefs.duckAmbient = saved.duckAmbient;
    if (typeof saved.autoTurn === 'boolean') prefs.autoTurn = saved.autoTurn;
  } catch {}

  const persist = () => {
    try { localStorage.setItem('lowf.reader.speech', JSON.stringify(prefs)); } catch {}
  };

  const lang = value =>
    typeof value === 'string' && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(value) ? value : 'vi-VN';
  const base = value => lang(value).toLowerCase().split('-')[0];
  const plain = value => String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
  const personaById = id => PERSONAS.find(p => p.id === id) || PERSONAS[0];
  const isSupported = () => neuralStatus.available || browserSupported;

  let probePromise = null;
  async function probeNeuralTTS() {
    if (neuralStatus.checked && neuralStatus.available) return neuralStatus;
    if (probePromise) return probePromise;
    probePromise = (async () => {
      try {
        const res = await fetch('/api/tts', { credentials: 'same-origin' });
        if (res.ok) {
          const j = await res.json();
          neuralStatus = { checked: true, available: !!j.available, provider: j.provider || 'browser' };
        } else {
          neuralStatus.checked = true;
        }
      } catch {
        neuralStatus.checked = true;
      }
      probePromise = null;
      for (const panel of panels) renderVoices(panel);
      announce();
      return neuralStatus;
    })();
    return probePromise;
  }

  function normalizedName(voice) {
    return String(voice?.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  function isCleanVoice(voice) {
    if (!voice || typeof voice.name !== 'string' || typeof voice.lang !== 'string') return false;
    return !NOVELTY_VOICES.test(normalizedName(voice));
  }
  function genderOf(voice) {
    const name = normalizedName(voice);
    if (/\bfemale\b|\bnu\b/.test(name)) return 'female';
    if (/\bmale\b|\bnam\b/.test(name)) return 'male';
    if (/\b(hoai\s?my|linh|samantha|ava|allison|susan|zira|hazel|aria|jenny|sonia|libby|michelle|ana|karen|moira|victoria|tessa|fiona|serena|veena|martha|nicky|mai|lan|thao)\b/.test(name)) return 'female';
    if (/\b(nam\s?minh|david|mark|george|guy|christopher|ryan|eric|davis|tony|roger|alex|daniel|thomas|oliver|rishi|aaron|arthur|gordon|minh|quang|hung)\b/.test(name)) return 'male';
    if (/^an(?: \(.*\))?$/.test(name)) return 'male';
    return 'unknown';
  }
  function qualityScore(voice, persona, targetLang) {
    const name = normalizedName(voice);
    const vLang = String(voice.lang || '').toLowerCase().replace('_', '-');
    if (base(vLang) !== base(targetLang)) return -1;
    let score = 100;
    if (/\b(natural|neural)\b/.test(name)) score += 70;
    else if (/\b(premium|enhanced|siri)\b/.test(name)) score += 52;
    else if (/\b(online|google)\b/.test(name)) score += 34;
    else if (voice.localService) score += 16;

    const vGender = genderOf(voice);
    if (persona) {
      if (vGender === persona.gender) score += 42;
      else if (vGender === 'unknown') score += 8;
      else score -= 18;
      const hintIdx = persona.hints.findIndex(h => name.includes(h));
      if (hintIdx >= 0) score += 38 - hintIdx * 3;
      const regIdx = persona.regions.indexOf(vLang);
      if (regIdx >= 0) score += 20 - regIdx * 4;
    } else if (vLang === lang(targetLang).toLowerCase()) {
      score += 16;
    }
    if (voice.default) score += 6;
    return score;
  }
  function cleanLanguageVoices(language) {
    return voices
      .filter(isCleanVoice)
      .filter(v => base(v.lang) === base(language))
      .sort((a, b) => qualityScore(b, null, language) - qualityScore(a, null, language) || a.name.localeCompare(b.name));
  }
  function chooseVoice(language, persona) {
    const clean = voices.filter(isCleanVoice);
    if (prefs.voiceURI) {
      const manual = clean.find(v => v.voiceURI === prefs.voiceURI && base(v.lang) === base(language));
      if (manual) return manual;
    }
    const ranked = clean
      .map(v => ({ voice: v, score: qualityScore(v, persona, language) }))
      .filter(item => item.score >= 0)
      .sort((a, b) => b.score - a.score || a.voice.name.localeCompare(b.voice.name));
    if (ranked.length) {
      const sameGender = ranked.filter(r => genderOf(r.voice) === persona.gender);
      if (sameGender.length > 1) {
        const personaGroup = PERSONAS.filter(p => p.gender === persona.gender);
        const slot = Math.max(0, personaGroup.findIndex(p => p.id === persona.id));
        const candidate = sameGender[Math.min(slot, sameGender.length - 1)];
        if (candidate && ranked[0].score - candidate.score <= 28) return candidate.voice;
      }
      return ranked[0].voice;
    }
    return clean.find(v => v.default) || clean[0] || voices[0] || null;
  }

  function clearHighlight() {
    for (const el of activeElements) {
      if (el && el.isConnected) el.classList.remove('reader-speaking-active');
    }
    activeElements = [];
    document.querySelectorAll('#readerBody .reader-speaking-active').forEach(el => el.classList.remove('reader-speaking-active'));
  }

  function highlightChunk(chunk) {
    const els = (chunk?.elements?.length ? chunk.elements : chunk?.element ? [chunk.element] : []).filter(el => el && el.isConnected);
    if (!els.length) {
      clearHighlight();
      return;
    }
    if (activeElements.length === els.length && activeElements.every((el, i) => el === els[i])) return;
    clearHighlight();
    activeElements = els;
    for (const el of els) el.classList.add('reader-speaking-active');
    try {
      const scrollHost = document.getElementById('readerScroll');
      if (scrollHost) {
        const hostRect = scrollHost.getBoundingClientRect();
        const elRect = els[0].getBoundingClientRect();
        if (elRect.top < hostRect.top + 48 || elRect.bottom > hostRect.bottom - 64) {
          els[0].scrollIntoView({
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            block: 'center'
          });
        }
      }
    } catch {}
  }

  // Rhythmic Podcast Phrasing:
  // - For Neural AI TTS: fast-start chunk #0 (~220 chars), rich continuous storytelling chunks #1+ (~780 chars = ~50s speech per call!)
  // - For Browser Fallback: keeps complete sentences intact without choppy comma pauses.
  function segmentSentences(text, language, forNeural, firstLimit = 220, nextLimit = 780) {
    const normalized = plain(text).replace(/\r\n?/g, '\n');
    if (!normalized) return [];
    let raw;
    try {
      raw = [...new Intl.Segmenter(lang(language), { granularity: 'sentence' }).segment(normalized)].map(s => s.segment);
    } catch {
      raw = normalized.match(/[^.!?。！？\n]+[.!?。！？…]*/gu) || [normalized];
    }

    if (forNeural) {
      const grouped = [];
      let buf = '';
      for (const s of raw) {
        const t = s.trim();
        if (!t) continue;
        const limit = grouped.length === 0 ? firstLimit : nextLimit;
        if (buf && buf.length + t.length + 1 > limit) {
          grouped.push(buf);
          buf = t.slice(0, 1100);
        } else {
          buf += (buf ? ' ' : '') + t;
        }
      }
      if (buf) grouped.push(buf);
      return grouped;
    }

    const output = [];
    for (const sentence of raw) {
      const trimmed = sentence.trim();
      if (!trimmed) continue;
      // Keep complete sentences intact (up to 220 chars) so TTS handles commas naturally without choppy stops!
      if (trimmed.length <= 220) {
        output.push(trimmed);
        continue;
      }
      const clauses = trimmed.split(/(?<=[;:\u2014\u2013…])\s+|(?<=,)\s+/u);
      let line = '';
      for (const clause of clauses) {
        if (line && line.length + clause.length + 1 > 210) {
          output.push(line);
          line = '';
        }
        if (clause.length <= 210) {
          line += (line ? ' ' : '') + clause;
        } else {
          for (const word of clause.split(/\s+/u)) {
            if (!word) continue;
            if (line && line.length + word.length + 1 > 210) {
              output.push(line);
              line = '';
            }
            line += (line ? ' ' : '') + word;
          }
        }
      }
      if (line) output.push(line);
    }
    return output;
  }

  function buildChunks(context) {
    const readerBody = document.getElementById('readerBody');
    const readerOpen = document.getElementById('reader')?.open;
    const forNeural = neuralStatus.available;
    const result = [];

    if (readerOpen && readerBody && !readerBody.hidden && context.type === 'chapters') {
      const blocks = [...readerBody.querySelectorAll('h2, p')].filter(el => !el.closest('.leaf-end-ornament,.page-loading,.scroll-chapter-next'));
      if (forNeural && blocks.length) {
        // Group consecutive short paragraphs into cohesive Podcast storytelling passages!
        let bufText = '';
        let bufEls = [];
        const flush = () => {
          if (!bufText.trim()) return;
          result.push({
            text: bufText.trim(),
            element: bufEls[0] || null,
            elements: [...bufEls],
            isHeading: bufEls.length === 1 && bufEls[0]?.tagName === 'H2',
            isDialogue: /^[“"‘'—\-–]/.test(bufText.trim()),
            isParagraphEnd: true
          });
          bufText = '';
          bufEls = [];
        };
        for (const el of blocks) {
          const t = plain(el.textContent);
          if (!t) continue;
          const limit = result.length === 0 ? 220 : 780;
          if (t.length > limit) {
            flush();
            const subParts = segmentSentences(t, context.language, true, limit, 780);
            for (const sp of subParts) {
              result.push({ text: sp, element: el, elements: [el], isHeading: el.tagName === 'H2', isDialogue: /^[“"‘'—\-–]/.test(sp), isParagraphEnd: true });
            }
            continue;
          }
          if (bufText && bufText.length + t.length + 2 > limit) flush();
          bufText += (bufText ? ' ' : '') + t;
          bufEls.push(el);
        }
        flush();
        if (result.length) return result;
      }
      for (const el of blocks) {
        const text = plain(el.textContent);
        if (!text) continue;
        const isHeading = el.tagName === 'H2';
        const parts = segmentSentences(text, context.language, false);
        parts.forEach((part, idx) => {
          result.push({
            text: part,
            element: el,
            elements: [el],
            isHeading,
            isDialogue: /^[“"‘'—\-–]/.test(part),
            isParagraphEnd: idx === parts.length - 1
          });
        });
      }
      if (result.length) return result;
    }

    if (forNeural) {
      const fullClean = plain(context.text).replace(/\n{2,}/g, ' ');
      const parts = segmentSentences(fullClean, context.language, true, 220, 780);
      parts.forEach((part, idx) => {
        result.push({
          text: part,
          element: null,
          elements: [],
          isHeading: idx === 0 && part.length < 90,
          isDialogue: /^[“"‘'—\-–]/.test(part),
          isParagraphEnd: true
        });
      });
      return result;
    }

    const paragraphs = plain(context.text).split(/\n{2,}/u);
    paragraphs.forEach((para, pIdx) => {
      const parts = segmentSentences(para, context.language, false);
      parts.forEach((part, idx) => {
        result.push({
          text: part,
          element: null,
          elements: [],
          isHeading: pIdx === 0 && parts.length === 1 && part.length < 100,
          isDialogue: /^[“"‘'—\-–]/.test(part),
          isParagraphEnd: idx === parts.length - 1
        });
      });
    });
    return result;
  }

  function naturalPauseMs(chunk, persona) {
    if (!chunk) return 0;
    const t = chunk.text.trim();
    let ms = 110;
    if (chunk.isHeading) ms = 420;
    else if (chunk.isParagraphEnd) ms = 280;
    else if (/[…]$|\.\.\.$/.test(t)) ms = 240;
    else if (/[?!？！]$/.test(t)) ms = 190;
    else if (/[;:\u2014]$/u.test(t)) ms = 90;
    else if (/,$/.test(t)) ms = 40;
    return Math.round(ms * (persona?.pauseMul || 1));
  }

  function contextFor(panel) {
    let context = {};
    try { context = panel.getContext() || {}; } catch {}
    const rawLang = plain(context.language) || 'vi';
    const fullLang = rawLang === 'en' ? 'en-US' : rawLang === 'vi' ? 'vi-VN' : lang(rawLang);
    return {
      text: plain(context.text),
      language: fullLang,
      type: context.type || '',
      title: plain(context.title)
    };
  }

  function announce() {
    for (const panel of panels) {
      const activePersona = personaById(prefs.persona);
      panel.play.textContent =
        status === 'paused' ? 'Tiếp tục nghe' : status === 'playing' && !previewingId ? 'Tạm dừng' : `Nghe giọng ${activePersona.name}`;
      panel.play.setAttribute('aria-label', panel.play.textContent);
      panel.stop.disabled = !isSupported() || status === 'idle';
      panel.status.textContent = message;
      panel.progress.textContent =
        chunks.length && status !== 'idle' && !previewingId ? `Đoạn ${Math.min(index + 1, chunks.length)} / ${chunks.length}` : '';

      panel.container.querySelectorAll('[data-speech-persona]').forEach(card => {
        const selected = card.dataset.speechPersona === prefs.persona;
        card.classList.toggle('active', selected);
        card.setAttribute('aria-pressed', String(selected));
      });
      panel.container.querySelectorAll('[data-speech-preview]').forEach(btn => {
        const isThis = previewingId === btn.dataset.speechPreview && status === 'playing';
        btn.textContent = isThis ? 'Đang thử…' : 'Nghe thử';
        btn.classList.toggle('is-playing', isThis);
      });
    }
    window.dispatchEvent(
      new CustomEvent('lowf:speech-state', {
        detail: { status, index, total: chunks.length, duckAmbient: prefs.duckAmbient }
      })
    );
  }

  function releaseAudio() {
    if (audioEl) {
      try { audioEl.pause(); audioEl.removeAttribute('src'); audioEl.load(); } catch {}
      audioEl.onended = null;
      audioEl.onerror = null;
      audioEl.ontimeupdate = null;
    }
    if (currentBlobUrl) {
      try { URL.revokeObjectURL(currentBlobUrl); } catch {}
      currentBlobUrl = '';
    }
    audioPrefetch.clear();
  }

  function stop({ quiet = false, preserveAutoTurn = false } = {}) {
    generation++;
    clearTimeout(pauseTimer);
    pauseTimer = null;
    current = null;
    releaseAudio();
    chunks = [];
    index = 0;
    settings = null;
    previewingId = '';
    if (!preserveAutoTurn) {
      autoTurning = false;
      autoSkipCount = 0;
    }
    status = 'idle';
    clearHighlight();
    if (browserSupported) {
      try { synth.cancel(); } catch {}
    }
    if (!quiet) message = isSupported() ? 'Đã dừng giọng đọc.' : 'Trình duyệt này chưa hỗ trợ đọc thành tiếng.';
    announce();
  }

  function onPageLoading() {
    if (autoTurning) {
      // Page is turning automatically because speech finished the previous page: pause audio cleanly but keep autoTurning armed!
      stop({ quiet: true, preserveAutoTurn: true });
      message = '🔄 Đang tự động lật sang trang tiếp theo…';
      announce();
      return;
    }
    if (status !== 'idle') stop({ quiet: true });
  }

  async function finish(token) {
    if (token !== generation) return;
    const wasSample = !!settings?.isSample;
    clearTimeout(pauseTimer);
    current = null;
    releaseAudio();
    previewingId = '';
    clearHighlight();

    // Auto page-turn when finishing a page/chapter hands-free!
    if (!wasSample && prefs.autoTurn && activePanel && typeof window.LowfReaderBridge?.nextPage === 'function') {
      autoTurning = true;
      autoSkipCount = 0;
      status = 'playing';
      message = '🔄 Đọc xong trang này — đang tự động lật sang trang tiếp theo…';
      announce();
      try {
        const res = await window.LowfReaderBridge.nextPage();
        if (res === 'turned') return; // lowf:readerchange will resume reading the new page automatically!
      } catch {}
      autoTurning = false;
    }

    status = 'idle';
    message = wasSample
      ? 'Đã phát xong câu nghe thử. Bấm Nghe để đọc toàn trang.'
      : '🎉 Đã đọc trọn vẹn nội dung cuốn sách này.';
    chunks = [];
    index = 0;
    settings = null;
    announce();
  }

  // ---- Neural Podcast Audio Fetcher with Cache API, 2-Chunk Lookahead & MediaSession ----
  function updateMediaSession(persona) {
    if (!('mediaSession' in navigator)) return;
    try {
      const title = document.getElementById('readerTitle')?.textContent?.trim() || 'Sách nói Lowf';
      const subtitle = document.getElementById('readerSubtitle')?.textContent?.trim() || 'Lowf Library';
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: `${persona?.name || 'Minh Quân'} · Podcast AI`,
        album: subtitle
      });
      navigator.mediaSession.playbackState = status === 'playing' ? 'playing' : status === 'paused' ? 'paused' : 'none';
      navigator.mediaSession.setActionHandler('play', () => { if (status === 'paused') togglePause(); });
      navigator.mediaSession.setActionHandler('pause', () => { if (status === 'playing') togglePause(); });
      navigator.mediaSession.setActionHandler('stop', () => stop());
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        if (status === 'playing' && index + 1 < chunks.length) {
          index++;
          const t = ++generation;
          clearTimeout(pauseTimer);
          if (audioEl) { try { audioEl.pause(); } catch {} }
          speakNextNeural(t);
        }
      });
    } catch {}
  }

  async function fetchNeuralBlob(text, personaId, language) {
    const cacheKey = `/__lowf_tts__/${encodeURIComponent(personaId)}/${encodeURIComponent(language)}/${encodeURIComponent(text)}`;
    if ('caches' in window) {
      try {
        const cache = await caches.open(TTS_CACHE_NAME);
        const hit = await cache.match(cacheKey);
        if (hit) return await hit.blob();
      } catch {}
    }
    let lastStatus = 502;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, persona: personaId, language })
      });
      if (res.ok) {
        const clone = res.clone();
        const blob = await res.blob();
        if ('caches' in window && blob.size > 512) {
          caches.open(TTS_CACHE_NAME).then(c => c.put(cacheKey, clone)).catch(() => {});
        }
        return blob;
      }
      lastStatus = res.status;
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await new Promise(r => setTimeout(r, 1400));
        continue;
      }
      break;
    }
    const err = new Error('Neural TTS unavailable');
    err.status = lastStatus;
    throw err;
  }

  function getOrPrefetchAudio(chunkIdx, personaId, language) {
    const ch = chunks[chunkIdx];
    if (!ch) return null;
    const key = `${chunkIdx}:${personaId}`;
    if (audioPrefetch.has(key)) return audioPrefetch.get(key);
    const p = fetchNeuralBlob(ch.text, personaId, language);
    audioPrefetch.set(key, p);
    return p;
  }

  async function speakNextNeural(token) {
    if (token !== generation || status !== 'playing') return;
    if (index >= chunks.length) {
      finish(token);
      return;
    }
    const chunk = chunks[index];
    const persona = settings.persona;
    if (!settings.isSample) {
      highlightChunk(chunk);
      updateMediaSession(persona);
    }

    try {
      const blob = await getOrPrefetchAudio(index, persona.id, settings.language);
      if (token !== generation || status !== 'playing') return;
      if (!audioEl) {
        audioEl = new Audio();
        audioEl.playsInline = true;
      }
      if (currentBlobUrl) { try { URL.revokeObjectURL(currentBlobUrl); } catch {} }
      currentBlobUrl = URL.createObjectURL(blob);
      audioEl.src = currentBlobUrl;
      audioEl.playbackRate = Math.max(0.75, Math.min(1.5, settings.rate));
      audioEl.volume = persona?.volume ?? 1;

      // Zero-burst smart prefetch: only prefetch next chunk once current audio passes 25% playback!
      // Prevents simultaneous burst 429 limits on Google AI Studio Free Tier while keeping 0ms gap between passages.
      let prefetchedNext = false;
      const triggerPrefetch = () => {
        if (prefetchedNext || token !== generation || status !== 'playing') return;
        if (index + 1 < chunks.length && !settings.isSample) {
          prefetchedNext = true;
          getOrPrefetchAudio(index + 1, persona.id, settings.language)?.catch(() => {});
        }
      };
      audioEl.ontimeupdate = () => {
        if (prefetchedNext || !audioEl) return;
        const dur = audioEl.duration;
        if (Number.isFinite(dur) && dur > 0 && (dur < 5 || audioEl.currentTime / dur >= 0.25)) {
          triggerPrefetch();
        }
      };
      audioEl.onended = () => {
        if (token !== generation) return;
        audioEl.ontimeupdate = null;
        const delay = settings.isSample ? 0 : Math.round(naturalPauseMs(chunk, persona) * 0.55);
        index++;
        announce();
        if (status === 'playing') {
          if (delay > 0 && index < chunks.length) pauseTimer = setTimeout(() => speakNextNeural(token), delay);
          else speakNextNeural(token);
        }
      };
      audioEl.onerror = () => {
        if (token !== generation) return;
        speakNextBrowser(token);
      };
      await audioEl.play();
    } catch {
      if (token !== generation) return;
      // Fallback for this hiccup without permanently disabling AI voice for future chapters
      if (browserSupported) {
        speakNextBrowser(token);
      } else {
        stop({ quiet: true });
        message = 'Giọng AI đang bận nhẹ, bạn bấm nghe lại sau vài giây nhé.';
        announce();
      }
    }
  }

  function speakNextBrowser(token) {
    if (token !== generation || status !== 'playing') return;
    if (index >= chunks.length) {
      finish(token);
      return;
    }
    const chunk = chunks[index];
    const persona = settings.persona;
    const utterance = new SpeechSynthesisUtterance(chunk.text);
    utterance.lang = settings.language;

    // Subtle natural contour (clamped near 1.0 so macOS/iOS Vietnamese voices never distort!)
    let rate = settings.rate * (persona?.rateMul || 1);
    let pitch = persona?.pitch || 1;
    if (chunk.isHeading) {
      rate *= 0.94;
      pitch = Math.max(0.93, pitch - 0.02);
    } else if (chunk.isDialogue) {
      pitch = Math.min(1.06, pitch + 0.02);
      rate *= 1.01;
    } else if (/\?$/.test(chunk.text)) {
      pitch = Math.min(1.06, pitch + 0.02);
    } else if (/[…]$|\.\.\.$/.test(chunk.text)) {
      rate *= 0.94;
    }
    utterance.rate = Math.max(0.72, Math.min(1.5, Number(rate.toFixed(2))));
    utterance.pitch = Math.max(0.92, Math.min(1.08, Number(pitch.toFixed(2))));
    utterance.volume = persona?.volume ?? 1;
    if (settings.voice) utterance.voice = settings.voice;

    current = utterance;
    if (!settings.isSample) highlightChunk(chunk);

    utterance.onend = () => {
      if (token !== generation || current !== utterance) return;
      current = null;
      const delay = settings.isSample ? 0 : naturalPauseMs(chunk, persona);
      index++;
      announce();
      if (status === 'playing') {
        if (delay > 0 && index < chunks.length) pauseTimer = setTimeout(() => speakNextBrowser(token), delay);
        else speakNextBrowser(token);
      }
    };

    utterance.onerror = event => {
      if (token !== generation || current !== utterance) return;
      const code = event.error;
      if (code === 'interrupted' || code === 'canceled') return;
      stop({ quiet: true });
      message =
        code === 'not-allowed'
          ? 'Trình duyệt cần thao tác chạm trực tiếp để phát âm thanh. Hãy bấm Nghe một lần nữa.'
          : 'Chưa phát được giọng đọc trên thiết bị này. Hãy thử một giọng khác bên trên.';
      announce();
    };

    try {
      synth.speak(utterance);
    } catch {
      stop({ quiet: true });
      message = 'Không mở được bộ đọc của trình duyệt. Hãy thử tải lại trang.';
      announce();
    }
  }

  function startChunks(nextChunks, language, persona, { isSample = false } = {}) {
    if (!isSupported()) {
      announce();
      return false;
    }
    if (!nextChunks.length) {
      message = 'Chưa có văn bản để đọc. Với PDF dạng ảnh quét, hãy chọn sách chữ hoặc PDF có lớp văn bản.';
      announce();
      return false;
    }
    stop({ quiet: true });
    const voice = browserSupported ? chooseVoice(language, persona) : null;
    chunks = nextChunks;
    index = 0;
    previewingId = isSample ? persona.id : '';
    settings = {
      language: voice?.lang || lang(language),
      voice,
      persona,
      rate: prefs.rate,
      isSample
    };
    status = 'playing';
    const engineTag = neuralStatus.available
      ? ` · 🎙️ AI Podcast (${neuralStatus.provider.toUpperCase()})`
      : voice ? ` (${voice.name.replace(/\s*Online \(Natural\).*/i, ' Neural')})` : '';
    message = isSample
      ? `Đang nghe thử giọng ${persona.name}${engineTag}…`
      : `Đang kể chuyện cùng ${persona.name}${engineTag}.`;
    announce();
    if (neuralStatus.available) {
      speakNextNeural(generation);
    } else {
      // Wait 45ms after synth.cancel() so Chrome/Safari never silently swallow the first utterance
      const tok = generation;
      pauseTimer = setTimeout(() => speakNextBrowser(tok), 45);
    }
    return true;
  }

  async function previewPersona(personaId, panel) {
    const persona = personaById(personaId);
    prefs.persona = persona.id;
    persist();
    if (previewingId === persona.id && status === 'playing') {
      stop();
      return;
    }
    await probeNeuralTTS();
    const context = contextFor(panel);
    const isEn = base(context.language) === 'en';
    const sampleText = isEn ? persona.sampleEn : persona.sampleVi;
    startChunks([{ text: sampleText, element: null, elements: [], isHeading: false, isDialogue: false, isParagraphEnd: true }], isEn ? 'en-US' : 'vi-VN', persona, { isSample: true });
  }

  async function toggle(panel) {
    activePanel = panel;
    if (status === 'playing' && !previewingId) {
      autoTurning = false;
      status = 'paused';
      clearTimeout(pauseTimer);
      if (neuralStatus.available && audioEl) {
        try { audioEl.pause(); } catch {}
      } else if (browserSupported) {
        try { synth.pause(); } catch {}
      }
      message = 'Đã tạm dừng. Bấm Tiếp tục nghe để đọc nối tiếp đoạn đang dở.';
      announce();
      return;
    }
    if (status === 'paused') {
      status = 'playing';
      message = `Đang tiếp tục kể chuyện cùng ${personaById(prefs.persona).name}.`;
      if (neuralStatus.available && audioEl && audioEl.src) {
        audioEl.play().catch(() => speakNextNeural(generation));
      } else {
        try { synth.resume(); } catch {}
        if (!current) speakNextBrowser(generation);
      }
      announce();
      return;
    }
    message = 'Đang kết nối giọng đọc Podcast AI…';
    announce();
    await probeNeuralTTS();
    const context = contextFor(panel);
    const built = buildChunks(context);
    startChunks(built, context.language, personaById(prefs.persona), { isSample: false });
  }

  function availability(language) {
    if (neuralStatus.available) {
      return `🎙️ Đã bật giọng AI Podcast chân thực (${neuralStatus.provider.toUpperCase()}) · ngắt nghỉ có hơi thở & tô sáng đoạn đang đọc.`;
    }
    if (!browserSupported) return message;
    const local = cleanLanguageVoices(language);
    const langLabel = base(language) === 'en' ? 'tiếng Anh' : 'tiếng Việt';
    const hasNeural = local.some(v => /\b(natural|neural|premium|enhanced|siri|online)\b/i.test(v.name));
    return hasNeural
      ? `Đã tối ưu nhịp ngắt nghỉ kể chuyện (${langLabel}). Gắn thêm GEMINI_API_KEY miễn phí trên Cloudflare để mở khoá giọng AI Podcast chân thực 100%.`
      : `Đang dùng bộ đọc ngắt nhịp tự nhiên trên máy (${langLabel}). Gắn GEMINI_API_KEY miễn phí (Google AI Studio) trên Cloudflare để bật giọng kể chuyện Podcast như người thật.`;
  }

  function updateVoices() {
    if (!browserSupported) return;
    try {
      voices = synth
        .getVoices()
        .filter(v => v && typeof v.name === 'string' && typeof v.lang === 'string')
        .sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
    } catch {
      voices = [];
    }
    for (const panel of panels) renderVoices(panel);
  }

  function renderVoices(panel) {
    const context = contextFor(panel);
    const select = panel.voices;
    const matching = cleanLanguageVoices(context.language);
    select.replaceChildren();
    const auto = document.createElement('option');
    auto.value = '';
    auto.textContent = neuralStatus.available
      ? `🎙️ Tự động dùng AI Podcast (${neuralStatus.provider.toUpperCase()})`
      : 'Tự động phối hợp giọng ngắt nhịp tốt nhất (Khuyên dùng)';
    select.append(auto);
    for (const voice of matching) {
      const option = document.createElement('option');
      option.value = voice.voiceURI;
      option.textContent = `${voice.name} · ${voice.lang}`;
      select.append(option);
    }
    if (prefs.voiceURI && !matching.some(v => v.voiceURI === prefs.voiceURI)) prefs.voiceURI = '';
    select.value = prefs.voiceURI;
    select.disabled = !browserSupported || matching.length === 0;
    panel.help.textContent = availability(context.language);
  }

  function mount(container, getContext) {
    if (!container || typeof getContext !== 'function') {
      throw new TypeError('Speech panel needs a container and context getter.');
    }
    for (const previous of [...panels]) {
      if (!previous.container.isConnected) previous.controls.destroy();
    }
    const existing = instances.get(container);
    if (existing) {
      existing.getContext = getContext;
      existing.controls.refresh();
      return existing.controls;
    }

    const cardsHTML = PERSONAS.map(
      p => `<div class="speech-persona-row">
        <button type="button" class="speech-persona ${p.id === prefs.persona ? 'active' : ''}" data-speech-persona="${p.id}" aria-pressed="${p.id === prefs.persona}">
          <span class="speech-persona-top"><strong>${p.name}</strong><em>${p.badge}</em></span>
          <small>${p.style}</small>
        </button>
        <button type="button" class="speech-preview-btn" data-speech-preview="${p.id}" aria-label="Nghe thử giọng ${p.name}">Nghe thử</button>
      </div>`
    ).join('');

    container.innerHTML = `<div class="speech-panel">
      <div class="speech-personas" role="group" aria-label="6 giọng Podcast đọc sách">${cardsHTML}</div>
      <div class="speech-controls">
        <label class="speech-field">
          <span>Nhịp kể chuyện <output data-speech="rate-label">${prefs.rate}×</output></span>
          <input data-speech="rate" type="range" min="0.75" max="1.45" step="0.05" value="${prefs.rate}" aria-label="Tốc độ đọc thành tiếng">
        </label>
        <label class="speech-duck-toggle">
          <input type="checkbox" data-speech="auto-turn" ${prefs.autoTurn ? 'checked' : ''}>
          <span>🔄 Tự động lật trang &amp; đọc tiếp khi hết trang</span>
        </label>
        <label class="speech-duck-toggle">
          <input type="checkbox" data-speech="duck" ${prefs.duckAmbient ? 'checked' : ''}>
          <span>Giữ nhạc nền / tiếng mưa dịu nhỏ (18%) khi nghe sách</span>
        </label>
      </div>
      <div class="speech-actions">
        <button type="button" class="reader-primary" data-speech="play">Nghe giọng ${personaById(prefs.persona).name}</button>
        <button type="button" data-speech="stop">Dừng</button>
        <span class="speech-progress" data-speech="progress"></span>
      </div>
      <p class="speech-status" data-speech="status" role="status" aria-live="polite"></p>
      <p class="speech-help" data-speech="help"></p>
      <details class="speech-advanced">
        <summary>Tùy chọn giọng hệ thống trên máy</summary>
        <label class="speech-field" style="margin-top:10px">
          <span>Giọng gốc của trình duyệt (đã lọc giọng máy)</span>
          <select data-speech="voice"></select>
        </label>
      </details>
    </div>`;

    const q = name => container.querySelector(`[data-speech="${name}"]`);
    const panel = {
      container, getContext,
      voices: q('voice'), rate: q('rate'), rateLabel: q('rate-label'),
      autoTurn: q('auto-turn'), duck: q('duck'), play: q('play'), stop: q('stop'),
      status: q('status'), progress: q('progress'), help: q('help')
    };

    const onClick = event => {
      const personaBtn = event.target.closest('[data-speech-persona]');
      if (personaBtn) {
        prefs.persona = personaBtn.dataset.speechPersona;
        prefs.voiceURI = '';
        persist();
        renderVoices(panel);
        if (status === 'playing' && !previewingId) {
          const currentIndex = index;
          const context = contextFor(panel);
          const built = buildChunks(context);
          if (built.length) {
            stop({ quiet: true });
            const persona = personaById(prefs.persona);
            const voice = browserSupported ? chooseVoice(context.language, persona) : null;
            chunks = built;
            index = Math.min(currentIndex, built.length - 1);
            settings = { language: voice?.lang || context.language, voice, persona, rate: prefs.rate, isSample: false };
            status = 'playing';
            message = `Đã chuyển sang giọng ${persona.name}.`;
            announce();
            if (neuralStatus.available) speakNextNeural(generation);
            else {
              const tok = generation;
              pauseTimer = setTimeout(() => speakNextBrowser(tok), 45);
            }
            return;
          }
        }
        announce();
        return;
      }
      const previewBtn = event.target.closest('[data-speech-preview]');
      if (previewBtn) previewPersona(previewBtn.dataset.speechPreview, panel);
    };
    const onVoice = () => { prefs.voiceURI = panel.voices.value; persist(); renderVoices(panel); };
    const onRate = () => {
      prefs.rate = Number(panel.rate.value);
      if (settings) settings.rate = prefs.rate;
      if (audioEl) audioEl.playbackRate = Math.max(0.75, Math.min(1.5, prefs.rate));
      panel.rateLabel.textContent = prefs.rate + '×';
      persist();
    };
    const onAutoTurn = () => { prefs.autoTurn = panel.autoTurn.checked; persist(); };
    const onDuck = () => { prefs.duckAmbient = panel.duck.checked; persist(); announce(); };
    const onPlay = () => { void toggle(panel); };
    const onStop = () => stop();

    container.addEventListener('click', onClick);
    panel.voices.addEventListener('change', onVoice);
    panel.rate.addEventListener('input', onRate);
    panel.autoTurn.addEventListener('change', onAutoTurn);
    panel.duck.addEventListener('change', onDuck);
    panel.play.addEventListener('click', onPlay);
    panel.stop.addEventListener('click', onStop);

    panel.controls = {
      refresh() { renderVoices(panel); announce(); },
      destroy() {
        panels.delete(panel);
        instances.delete(container);
        if (activePanel === panel) activePanel = null;
        container.removeEventListener('click', onClick);
        panel.voices.removeEventListener('change', onVoice);
        panel.rate.removeEventListener('input', onRate);
        panel.autoTurn.removeEventListener('change', onAutoTurn);
        panel.duck.removeEventListener('change', onDuck);
        panel.play.removeEventListener('click', onPlay);
        panel.stop.removeEventListener('click', onStop);
        if (!panels.size) stop({ quiet: true });
      }
    };

    panels.add(panel);
    instances.set(container, panel);
    updateVoices();
    void probeNeuralTTS();
    renderVoices(panel);
    announce();
    return panel.controls;
  }

  if (browserSupported) {
    synth.addEventListener?.('voiceschanged', updateVoices);
    updateVoices();
  }
  void probeNeuralTTS();

  window.addEventListener('lowf:readerchange', async () => {
    if (!autoTurning || !activePanel) return;
    const context = contextFor(activePanel);
    if (!context.text || context.text.length < 12) {
      // Auto-skip blank/cover/image-only PDF pages (up to 3 pages) so hands-free listening keeps flowing!
      if (autoSkipCount < 3 && typeof window.LowfReaderBridge?.nextPage === 'function') {
        autoSkipCount++;
        const res = await window.LowfReaderBridge.nextPage().catch(() => 'end');
        if (res === 'turned') return;
      }
      autoTurning = false;
      status = 'idle';
      message = 'Trang tiếp theo là trang ảnh không có chữ. Đã tạm dừng giọng đọc.';
      announce();
      return;
    }
    autoTurning = false;
    autoSkipCount = 0;
    const built = buildChunks(context);
    if (built.length) {
      startChunks(built, context.language, personaById(prefs.persona), { isSample: false });
    }
  });

  window.LowfSpeech = {
    mount,
    stop: () => stop(),
    onPageLoading,
    speakWord(text, language = 'en') {
      const targetLang = language === 'en' ? 'en-US' : language === 'vi' ? 'vi-VN' : lang(language);
      const persona = personaById(prefs.persona);
      return startChunks(
        [{ text: plain(text).slice(0, 500), element: null, elements: [], isHeading: false, isDialogue: false, isParagraphEnd: true }],
        targetLang,
        persona,
        { isSample: true }
      );
    }
  };
  window.addEventListener('pagehide', () => stop({ quiet: true }));
})();
