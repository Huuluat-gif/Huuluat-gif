(() => {
  'use strict';

  const NOTE_FREQ = {
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, A4: 440.00, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.00, B5: 987.77,
    G3: 196.00, C3: 130.81, F3: 174.61, D3: 146.83, A3: 220.00
  };

  const SONGS = [
    {
      name: 'Jingle Bells',
      tempo: 225,
      notes: [
        ['E5', 1, 'C4'], ['E5', 1], ['E5', 2, 'G3'],
        ['E5', 1, 'C4'], ['E5', 1], ['E5', 2, 'G3'],
        ['E5', 1, 'C4'], ['G5', 1], ['C5', 1.5, 'E4'], ['D5', 0.5], ['E5', 4, 'C4'],
        ['F5', 1, 'F3'], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
        ['F5', 1, 'C4'], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
        ['E5', 1, 'D4'], ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 2, 'G3'], ['G5', 2, 'G3'],
        ['E5', 1, 'C4'], ['E5', 1], ['E5', 2, 'G3'],
        ['E5', 1, 'C4'], ['E5', 1], ['E5', 2, 'G3'],
        ['E5', 1, 'C4'], ['G5', 1], ['C5', 1.5, 'E4'], ['D5', 0.5], ['E5', 4, 'C4'],
        ['F5', 1, 'F3'], ['F5', 1], ['F5', 1.5], ['F5', 0.5],
        ['F5', 1, 'C4'], ['E5', 1], ['E5', 1], ['E5', 0.5], ['E5', 0.5],
        ['G5', 1, 'G3'], ['G5', 1], ['F5', 1], ['D5', 1], ['C5', 4, 'C4']
      ]
    },
    {
      name: 'We Wish You a Merry Christmas',
      tempo: 250,
      notes: [
        ['G4', 1, 'G3'],
        ['C5', 1, 'C4'], ['C5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 1, 'F3'], ['A4', 1], ['A4', 1],
        ['D5', 1, 'D4'], ['D5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5], ['B4', 1, 'G3'], ['G4', 1], ['G4', 1],
        ['E5', 1, 'C4'], ['E5', 0.5], ['F5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 1, 'A3'], ['A4', 1], ['G4', 0.5], ['G4', 0.5],
        ['A4', 1, 'F3'], ['D5', 1, 'G3'], ['B4', 1, 'G3'], ['C5', 3, 'C4']
      ]
    },
    {
      name: 'Silent Night',
      tempo: 330,
      notes: [
        ['G4', 1.5, 'C4'], ['A4', 0.5], ['G4', 1], ['E4', 3, 'C4'],
        ['G4', 1.5, 'C4'], ['A4', 0.5], ['G4', 1], ['E4', 3, 'C4'],
        ['D5', 2, 'G3'], ['D5', 1], ['B4', 3, 'G3'],
        ['C5', 2, 'C4'], ['C5', 1], ['G4', 3, 'C4'],
        ['A4', 2, 'F3'], ['A4', 1], ['C5', 1.5, 'F3'], ['B4', 0.5], ['A4', 1],
        ['G4', 1.5, 'C4'], ['A4', 0.5], ['G4', 1], ['E4', 3, 'C4'],
        ['D5', 2, 'G3'], ['D5', 1], ['F5', 1.5, 'G3'], ['D5', 0.5], ['B4', 1],
        ['C5', 3, 'C4'], ['E5', 3, 'C4'],
        ['C5', 1, 'G3'], ['G4', 1], ['E4', 1], ['G4', 1.5, 'G3'], ['F4', 0.5], ['D4', 1], ['C4', 4, 'C3']
      ]
    }
  ];

  const st = {
    raf: 0,
    t0: performance.now(),
    lastFrame: 0,
    mouseX: 0.5,
    mouseY: 0.5,
    giftBurst: 0,
    beatPulse: 0,
    sparkles: [],
    cursorDust: [],
    musicNotes: [],
    santa: { x: -280, speed: 2.0, yBase: 24 },
    heroCanvas: null,
    heroCtx: null,
    heroSize: { w: 0, h: 0, visible: true },
    widgetPairs: [],
    treeSprites: { light: null, dark: null },
    music: { ctx: null, playing: false, songIdx: 0, noteIdx: 0, timer: 0, libNoteTimer: 0 }
  };

  function srand(seed) {
    let s = seed % 2147483647;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  }

  const TREE_TIERS = (() => {
    const rand = srand(20261225);
    const list = [];
    const tiers = 15;
    for (let tier = 0; tier < tiers; tier++) {
      const p = tier / (tiers - 1);
      const y = -32 - p * 204;
      const halfW = 98 * Math.pow(1 - p * 0.87, 0.92) + 8;
      const count = Math.max(5, Math.round(18 - p * 11));
      for (let b = 0; b < count; b++) {
        const frac = count === 1 ? 0 : (b / (count - 1)) * 2 - 1;
        const bx = frac * halfW + (rand() - 0.5) * 10 * (1 - p * 0.6);
        const by = y + Math.abs(frac) * 16 + (rand() - 0.5) * 7;
        const len = (26 - p * 11) * (0.85 + rand() * 0.32);
        const ang = frac * 0.78 + (rand() - 0.5) * 0.2;
        const depth = 1 - Math.abs(frac) * 0.55;
        const snow = 0.35 + rand() * 0.55;
        list.push({ p, bx, by, len, ang, depth, snow, phase: rand() * 6.28 });
      }
    }
    return list;
  })();

  const widgetFlakes = Array.from({ length: 30 }, () => ({
    x: Math.random(), y: Math.random(),
    r: 0.9 + Math.random() * 1.8, vy: 0.0014 + Math.random() * 0.0022
  }));

  function isChristmasActive() {
    return document.documentElement.dataset.season === 'christmas';
  }

  function isLightTheme() {
    return document.documentElement.dataset.theme !== 'dark';
  }

  // ---- Web Audio Music Box & Kho Nhac Bridge ----
  function playCelestaNote(freq, durSec, volume, isBass) {
    if (!st.music.ctx || !freq) return;
    const now = st.music.ctx.currentTime;
    const master = st.music.ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(volume, now + (isBass ? 0.03 : 0.012));
    master.gain.exponentialRampToValueAtTime(0.0001, now + durSec + (isBass ? 0.85 : 0.72));
    master.connect(st.music.ctx.destination);

    const osc1 = st.music.ctx.createOscillator();
    osc1.type = isBass ? 'triangle' : 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc1.connect(master);
    osc1.start(now);
    osc1.stop(now + durSec + 0.9);

    if (!isBass) {
      const ovGain = st.music.ctx.createGain();
      ovGain.gain.setValueAtTime(volume * 0.24, now);
      ovGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      ovGain.connect(st.music.ctx.destination);
      const osc2 = st.music.ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, now);
      osc2.connect(ovGain);
      osc2.start(now);
      osc2.stop(now + 0.38);
    }
  }

  function spawnFloatingNote() {
    const syms = ['♪', '♫', '✦', '♬'];
    st.musicNotes.push({
      sym: syms[Math.floor(Math.random() * syms.length)],
      x: (Math.random() - 0.5) * 90,
      y: -115 - Math.random() * 80,
      vy: -0.75 - Math.random() * 0.65,
      vx: (Math.random() - 0.5) * 0.5,
      life: 1,
      size: 13 + Math.random() * 6
    });
  }

  function stepMusicBox() {
    if (!st.music.playing) return;
    const song = SONGS[st.music.songIdx];
    const item = song.notes[st.music.noteIdx];
    if (!item) {
      st.music.songIdx = (st.music.songIdx + 1) % SONGS.length;
      st.music.noteIdx = 0;
      updateTreeBadge();
      st.music.timer = setTimeout(stepMusicBox, 650);
      return;
    }
    const [noteName, beats, bassName] = item;
    const ms = beats * song.tempo;
    playCelestaNote(NOTE_FREQ[noteName], ms / 1000, 0.14, false);
    if (bassName) playCelestaNote(NOTE_FREQ[bassName], (ms / 1000) * 1.4, 0.08, true);
    st.beatPulse = 1.0;
    spawnFloatingNote();
    st.music.noteIdx++;
    st.music.timer = setTimeout(stepMusicBox, ms);
  }

  function stopMusicBox() {
    st.music.playing = false;
    clearTimeout(st.music.timer);
    clearInterval(st.music.libNoteTimer);
  }

  function updateTreeBadge() {
    if (!isChristmasActive()) return;
    const badges = document.querySelectorAll('.season-stage-widget .season-stage-badge');
    if (!badges.length) return;
    const br = window.LowfChristmasBridge;
    const libPlaying = !!br?.isLibraryTrackPlaying?.();
    badges.forEach(badge => {
      if (libPlaying) {
        const title = br?.getTrackTitle?.() || 'Nhạc Giáng Sinh';
        badge.textContent = `🎵 ${title} · Bấm cây để tắt`;
        badge.classList.add('xmas-music-live');
      } else if (st.music.playing) {
        badge.textContent = `🎵 ${SONGS[st.music.songIdx].name} · Bấm cây để tắt`;
        badge.classList.add('xmas-music-live');
      } else {
        badge.textContent = '🎄 Cây Thông Noel 3D · 🎵 Bấm phát nhạc';
        badge.classList.remove('xmas-music-live');
      }
    });
  }

  function toggleTreeMusic() {
    const br = window.LowfChristmasBridge;
    const trackId = br?.getTrackId?.() || '';
    if (trackId && br?.hasTrack?.(trackId)) {
      stopMusicBox();
      const nowPlaying = br.toggleLibraryTrack(trackId);
      clearInterval(st.music.libNoteTimer);
      if (nowPlaying) {
        st.music.libNoteTimer = setInterval(() => {
          if (!br?.isLibraryTrackPlaying?.()) {
            clearInterval(st.music.libNoteTimer);
            updateTreeBadge();
            return;
          }
          st.beatPulse = 0.85;
          spawnFloatingNote();
        }, 560);
      }
      updateTreeBadge();
      return;
    }

    if (st.music.playing) {
      stopMusicBox();
      updateTreeBadge();
      return;
    }
    if (br?.stopLibraryTrack) br.stopLibraryTrack();
    if (!st.music.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      st.music.ctx = new AC();
    }
    if (st.music.ctx.state === 'suspended') st.music.ctx.resume();
    st.music.playing = true;
    stepMusicBox();
    updateTreeBadge();
  }

  function triggerGiftSurprise() {
    st.giftBurst = 1.0;
    const hw = st.heroCanvas?.parentElement?.clientWidth || 720;
    const hh = st.heroCanvas?.parentElement?.clientHeight || 340;
    const ox = hw - 96, oy = hh - 42;
    for (let i = 0; i < 44; i++) {
      const a = (Math.PI * 2 * i) / 44 + (Math.random() - 0.5) * 0.25;
      const v = 1.6 + Math.random() * 4.5;
      st.sparkles.push({
        x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2.3,
        life: 1, r: 1.8 + Math.random() * 3.0,
        c: ['#ffe28a', '#ff7c7c', '#fff7dc', '#8ae6b2', '#d4aa62'][i % 5]
      });
    }
    window.LowfChristmasBridge?.rewardGift?.();
  }

  // ---- Drawing Primitives ----
  function drawIsometricGift(ctx, cx, by, w, d, h, frontCol, sideCol, topCol, ribCol, ribHi) {
    ctx.save();
    ctx.translate(cx, by);
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(0, 4, (w + d) * 0.52, d * 0.36, 0, 0, Math.PI * 2);
    ctx.fill();

    const lx = -w, ly = -w * 0.32;
    const rx = d, ry = -d * 0.36;

    ctx.fillStyle = frontCol;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(lx, ly); ctx.lineTo(lx, ly - h); ctx.lineTo(0, -h);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = sideCol;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(rx, ry); ctx.lineTo(rx, ry - h); ctx.lineTo(0, -h);
    ctx.closePath(); ctx.fill();

    const ov = 1.07;
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(lx * ov, ly * ov - h);
    ctx.lineTo((lx + rx) * ov, (ly + ry) * ov - h);
    ctx.lineTo(rx * ov, ry * ov - h);
    ctx.closePath(); ctx.fill();

    const rf = 0.22;
    ctx.fillStyle = ribCol;
    ctx.beginPath();
    ctx.moveTo(lx * (0.5 - rf / 2), ly * (0.5 - rf / 2));
    ctx.lineTo(lx * (0.5 + rf / 2), ly * (0.5 + rf / 2));
    ctx.lineTo(lx * (0.5 + rf / 2), ly * (0.5 + rf / 2) - h);
    ctx.lineTo(lx * (0.5 - rf / 2), ly * (0.5 - rf / 2) - h);
    ctx.closePath(); ctx.fill();

    ctx.beginPath();
    ctx.moveTo(rx * (0.5 - rf / 2), ry * (0.5 - rf / 2));
    ctx.lineTo(rx * (0.5 + rf / 2), ry * (0.5 + rf / 2));
    ctx.lineTo(rx * (0.5 + rf / 2), ry * (0.5 + rf / 2) - h);
    ctx.lineTo(rx * (0.5 - rf / 2), ry * (0.5 - rf / 2) - h);
    ctx.closePath(); ctx.fill();

    const topCx = (lx + rx) * 0.5, topCy = (ly + ry) * 0.5 - h;
    ctx.strokeStyle = ribHi;
    ctx.lineWidth = Math.max(2.4, w * 0.16);
    ctx.beginPath();
    ctx.moveTo(lx * 0.5, ly * 0.5 - h); ctx.lineTo(lx * 0.5 + rx, ly * 0.5 + ry - h);
    ctx.moveTo(rx * 0.5, ry * 0.5 - h); ctx.lineTo(rx * 0.5 + lx, ry * 0.5 + ly - h);
    ctx.stroke();

    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.ellipse(topCx - 5.5, topCy - 3.5, 5.5, 3, -0.45, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(topCx + 5.5, topCy - 3.5, 5.5, 3, 0.45, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = ribHi;
    ctx.beginPath(); ctx.arc(topCx, topCy - 1.5, 2.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function getStaticTreeSprite(isLight) {
    const key = isLight ? 'light' : 'dark';
    if (st.treeSprites[key]) return st.treeSprites[key];
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = 280, H = 310;
    const off = document.createElement('canvas');
    off.width = Math.round(W * dpr);
    off.height = Math.round(H * dpr);
    const ctx = off.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(W / 2, H - 32);

    const snowMound = ctx.createRadialGradient(0, 6, 12, 0, 14, 126);
    snowMound.addColorStop(0, isLight ? 'rgba(90,70,48,0.18)' : 'rgba(220,234,246,0.16)');
    snowMound.addColorStop(0.55, isLight ? 'rgba(200,163,106,0.08)' : 'rgba(180,204,225,0.05)');
    snowMound.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = snowMound;
    ctx.beginPath(); ctx.ellipse(0, 12, 126, 22, 0, 0, Math.PI * 2); ctx.fill();

    const trunk = ctx.createLinearGradient(-13, 0, 13, 0);
    trunk.addColorStop(0, '#231309'); trunk.addColorStop(0.45, '#5b371e'); trunk.addColorStop(1, '#1d0f06');
    ctx.fillStyle = trunk;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-12, -38, 24, 46, 4); else ctx.rect(-12, -38, 24, 46);
    ctx.fill();

    const coreGrad = ctx.createLinearGradient(0, -238, 0, -20);
    coreGrad.addColorStop(0, '#0a2419'); coreGrad.addColorStop(0.5, '#071c13'); coreGrad.addColorStop(1, '#04120c');
    ctx.fillStyle = coreGrad;
    ctx.beginPath(); ctx.moveTo(0, -238); ctx.lineTo(86, -24); ctx.lineTo(-86, -24); ctx.closePath(); ctx.fill();

    for (let idx = 0; idx < TREE_TIERS.length; idx++) {
      const b = TREE_TIERS[idx];
      ctx.save();
      ctx.translate(b.bx, b.by);
      ctx.rotate(b.ang);
      const gBase = Math.round(34 + b.p * 26 + b.depth * 32);
      const rBase = Math.round(gBase * 0.34);
      const blBase = Math.round(gBase * 0.62);
      ctx.fillStyle = `rgb(${rBase},${gBase},${blBase})`;
      ctx.beginPath();
      ctx.moveTo(0, -b.len * 0.68);
      ctx.quadraticCurveTo(b.len * 0.56, 0, b.len * 0.38, b.len * 0.72);
      ctx.quadraticCurveTo(0, b.len * 0.95, -b.len * 0.38, b.len * 0.72);
      ctx.quadraticCurveTo(-b.len * 0.56, 0, 0, -b.len * 0.68);
      ctx.fill();

      ctx.strokeStyle = `rgba(${rBase + 22},${gBase + 38},${blBase + 22},0.85)`;
      ctx.lineWidth = 1.25;
      for (let n = -3; n <= 3; n++) {
        ctx.beginPath(); ctx.moveTo(0, -b.len * 0.22); ctx.lineTo(n * b.len * 0.145, b.len * 0.68); ctx.stroke();
      }
      ctx.fillStyle = `rgba(246, 250, 255, ${b.snow * (0.45 + b.depth * 0.42)})`;
      ctx.beginPath(); ctx.ellipse(0, b.len * 0.52, b.len * 0.36, b.len * 0.16, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(224, 186, 114, 0.48)';
    ctx.lineWidth = 2.2;
    for (let g = 0; g < 4; g++) {
      const gy = -56 - g * 44, gw = 76 - g * 16;
      ctx.beginPath(); ctx.moveTo(-gw, gy - 8); ctx.quadraticCurveTo(0, gy + 16, gw, gy - 12); ctx.stroke();
    }

    const baubles = [
      [-52, -54, 7.6, '#9c1c27', '#ffadb4'], [48, -50, 7.8, '#c89b4b', '#fff3c4'],
      [-6, -70, 7.2, '#8b1924', '#ffa4ac'], [-38, -104, 6.8, '#d4aa62', '#fff4cc'],
      [34, -98, 7.0, '#9e1d28', '#ffabb2'], [6, -126, 6.5, '#ede4d2', '#ffffff'],
      [-24, -152, 6.0, '#9c1c27', '#ffadb4'], [22, -146, 5.8, '#c89b4b', '#fff3c4'],
      [-5, -182, 5.2, '#d4aa62', '#fff4cc'], [58, -74, 6.2, '#ede4d2', '#ffffff'],
      [-62, -78, 6.4, '#c89b4b', '#fff3c4'], [14, -198, 4.6, '#9c1c27', '#ffadb4']
    ];
    for (const [bx, by, r, col, hi] of baubles) {
      const bg = ctx.createRadialGradient(bx - r * 0.35, by - r * 0.35, r * 0.1, bx, by, r);
      bg.addColorStop(0, hi); bg.addColorStop(0.32, col); bg.addColorStop(1, '#18080a');
      ctx.fillStyle = bg;
      ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.ellipse(bx - r * 0.32, by - r * 0.32, r * 0.24, r * 0.14, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#dec082';
      ctx.fillRect(bx - 2.1, by - r - 2.2, 4.2, 2.6);
    }

    ctx.save();
    ctx.translate(0, -242);
    ctx.fillStyle = '#f8da84'; ctx.strokeStyle = '#fff8dc'; ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const rr = i % 4 === 0 ? 16 : i % 2 === 0 ? 9.5 : 4.2;
      const a = (i * Math.PI) / 8 - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();

    drawIsometricGift(ctx, -56, 4, 24, 18, 22, '#921c27', '#5a0e15', '#b32835', '#d6ae64', '#f7dfa4');
    drawIsometricGift(ctx, 56, 6, 22, 18, 20, '#1d4d38', '#0f2d20', '#29684d', '#d6ae64', '#f7dfa4');
    drawIsometricGift(ctx, -18, 12, 22, 17, 24, '#ebe1ce', '#c9baa0', '#faf4e8', '#9c202b', '#c4323f');
    drawIsometricGift(ctx, 20, 13, 20, 16, 19, '#b88940', '#7e5a22', '#d6a95c', '#f8f1e3', '#ffffff');
    drawIsometricGift(ctx, -84, 10, 16, 13, 14, '#24384e', '#142130', '#314b68', '#d6ae64', '#f7dfa4');

    st.treeSprites[key] = { canvas: off, w: W, h: H };
    return st.treeSprites[key];
  }

  function drawGift3D(ctx, x, y, w, h, d, bodyCol, sideCol, topCol, ribCol, tiltAng) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tiltAng || 0);
    ctx.fillStyle = 'rgba(6, 14, 18, 0.34)';
    ctx.beginPath(); ctx.ellipse(d * 0.25, 3, w * 0.65, 5.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = sideCol;
    ctx.beginPath();
    ctx.moveTo(w / 2, -h); ctx.lineTo(w / 2 + d, -h - d * 0.42); ctx.lineTo(w / 2 + d, -d * 0.42); ctx.lineTo(w / 2, 0);
    ctx.closePath(); ctx.fill();
    const fg = ctx.createLinearGradient(-w / 2, -h, w / 2, 0);
    fg.addColorStop(0, bodyCol); fg.addColorStop(1, sideCol);
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h, w, h, [2, 2, 3, 3]); ctx.fill();
    const lw = w + 3, ld = d + 1.5;
    ctx.fillStyle = topCol;
    ctx.beginPath();
    ctx.moveTo(-lw / 2, -h); ctx.lineTo(-lw / 2 + ld, -h - ld * 0.42); ctx.lineTo(lw / 2 + ld, -h - ld * 0.42); ctx.lineTo(lw / 2, -h);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = bodyCol; ctx.fillRect(-lw / 2, -h, lw, 5.5);
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-w / 2, -h + 5.5, w, 2);
    const rw = Math.max(3.6, w * 0.17);
    ctx.fillStyle = ribCol;
    ctx.fillRect(-rw / 2, -h, rw, h);
    ctx.fillRect(-w / 2, -h * 0.56, w, rw * 0.75);
    ctx.beginPath();
    ctx.moveTo(w / 2 + d * 0.36, -h - d * 0.15); ctx.lineTo(w / 2 + d * 0.64, -h - d * 0.27);
    ctx.lineTo(w / 2 + d * 0.64, -d * 0.27); ctx.lineTo(w / 2 + d * 0.36, -d * 0.15);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-rw / 2, -h); ctx.lineTo(-rw / 2 + ld, -h - ld * 0.42);
    ctx.lineTo(rw / 2 + ld, -h - ld * 0.42); ctx.lineTo(rw / 2, -h);
    ctx.closePath(); ctx.fill();
    const bx = ld * 0.48, by = -h - ld * 0.22;
    ctx.strokeStyle = ribCol; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(bx - 5.5, by - 3.5, 6.2, 3.4, -0.42, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(bx + 5.5, by - 3.5, 6.2, 3.4, 0.42, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff5d1'; ctx.beginPath(); ctx.arc(bx, by - 2, 2.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawRealisticChristmasTree(ctx, cx, baseY, scale, t, tiltX, isLight) {
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(scale, scale);

    const sway = Math.sin(t * 1.15) * 0.012 + tiltX * 0.016;
    const bounce = st.giftBurst > 0 ? Math.sin(st.giftBurst * Math.PI * 3) * 4 * st.giftBurst : 0;
    const musicBoost = st.beatPulse * 0.14;

    // 1. Ambient golden ground glow & snow shadow
    const groundAura = ctx.createRadialGradient(0, -14, 12, 0, -4, 128 + st.beatPulse * 12);
    groundAura.addColorStop(0, isLight ? `rgba(255,224,146,${0.34 + musicBoost})` : `rgba(255,206,112,${0.26 + musicBoost})`);
    groundAura.addColorStop(0.55, isLight ? 'rgba(190,212,232,0.22)' : 'rgba(90,140,115,0.08)');
    groundAura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = groundAura;
    ctx.beginPath(); ctx.ellipse(0, -4, 124, 32, 0, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = isLight ? 'rgba(38,52,68,0.18)' : 'rgba(0,0,0,0.48)';
    ctx.beginPath(); ctx.ellipse(tiltX * -3, 2, 84, 14, 0, 0, Math.PI * 2); ctx.fill();

    // 2. Back-row 3D Gift Boxes
    drawGift3D(ctx, -56 + tiltX * 2, -4 - bounce * 0.4, 24, 22, 9, '#1f4168', '#11253d', '#335f91', '#d9e6f5', -0.04);
    drawGift3D(ctx, 56 + tiltX * 2, -4 - bounce * 0.4, 26, 20, 9, '#8c2032', '#52101c', '#b83247', '#f6d584', 0.04);

    // 3. Textured 3D Wood Trunk
    const trunkG = ctx.createLinearGradient(-12, -40, 14, 0);
    trunkG.addColorStop(0, '#3a2214'); trunkG.addColorStop(0.45, '#5e3922'); trunkG.addColorStop(1, '#26140b');
    ctx.fillStyle = trunkG;
    ctx.beginPath(); ctx.moveTo(-11, 2); ctx.lineTo(-8, -36); ctx.lineTo(8, -36); ctx.lineTo(12, 2); ctx.closePath(); ctx.fill();

    // 4. Volumetric 7-Tier Layered Nordic Spruce Foliage
    ctx.save();
    ctx.translate(0, -bounce * 0.5);
    ctx.rotate(sway);

    const tiers = [
      { y: -30,  w: 88, h: 48, lobes: 7 },
      { y: -62,  w: 78, h: 46, lobes: 7 },
      { y: -92,  w: 67, h: 43, lobes: 6 },
      { y: -120, w: 56, h: 40, lobes: 6 },
      { y: -146, w: 44, h: 36, lobes: 5 },
      { y: -170, w: 32, h: 32, lobes: 5 },
      { y: -191, w: 20, h: 28, lobes: 3 },
    ];

    const innerGlow = ctx.createRadialGradient(0, -112, 8, 0, -112, 96);
    innerGlow.addColorStop(0, `rgba(255,222,134,${0.22 + musicBoost})`);
    innerGlow.addColorStop(1, 'rgba(255,222,134,0)');
    ctx.fillStyle = innerGlow;
    ctx.beginPath(); ctx.ellipse(0, -112, 88, 96, 0, 0, Math.PI * 2); ctx.fill();

    for (let ti = 0; ti < tiers.length; ti++) {
      const tier = tiers[ti];
      const shift = tiltX * (ti * 0.55 - 1.2);
      ctx.save();
      ctx.translate(shift, 0);

      ctx.fillStyle = '#072215';
      ctx.beginPath();
      ctx.moveTo(0, tier.y - tier.h);
      ctx.quadraticCurveTo(tier.w * 0.56, tier.y - tier.h * 0.22, tier.w, tier.y + 4);
      for (let k = tier.lobes - 1; k >= 0; k--) {
        const x1 = -tier.w + (2 * tier.w * (k + 0.5)) / tier.lobes;
        const x0 = -tier.w + (2 * tier.w * k) / tier.lobes;
        ctx.quadraticCurveTo(x1, tier.y + 13, x0, tier.y + 4);
      }
      ctx.quadraticCurveTo(-tier.w * 0.56, tier.y - tier.h * 0.22, 0, tier.y - tier.h);
      ctx.closePath(); ctx.fill();

      const pineG = ctx.createRadialGradient(-tier.w * 0.24, tier.y - tier.h * 0.55, 4, 0, tier.y - tier.h * 0.2, tier.w * 1.15);
      pineG.addColorStop(0, '#2a8552'); pineG.addColorStop(0.42, '#175e39');
      pineG.addColorStop(0.82, '#0d3e24'); pineG.addColorStop(1, '#072716');
      ctx.fillStyle = pineG;
      ctx.beginPath();
      ctx.moveTo(0, tier.y - tier.h);
      ctx.quadraticCurveTo(tier.w * 0.52, tier.y - tier.h * 0.28, tier.w * 0.97, tier.y);
      for (let k = tier.lobes - 1; k >= 0; k--) {
        const x1 = -tier.w * 0.97 + (1.94 * tier.w * (k + 0.5)) / tier.lobes;
        const x0 = -tier.w * 0.97 + (1.94 * tier.w * k) / tier.lobes;
        ctx.quadraticCurveTo(x1, tier.y + 9, x0, tier.y);
      }
      ctx.quadraticCurveTo(-tier.w * 0.52, tier.y - tier.h * 0.28, 0, tier.y - tier.h);
      ctx.closePath(); ctx.fill();

      for (let k = 0; k < tier.lobes; k++) {
        const bx = -tier.w * 0.84 + (1.68 * tier.w * (k + 0.5)) / tier.lobes;
        const by = tier.y + 2;
        ctx.strokeStyle = 'rgba(72,168,112,0.34)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(bx * 0.62, tier.y - tier.h * 0.45); ctx.quadraticCurveTo(bx * 0.88, tier.y - tier.h * 0.12, bx, by); ctx.stroke();
        const snowG = ctx.createRadialGradient(bx, by - 1, 1, bx, by, 12);
        snowG.addColorStop(0, isLight ? 'rgba(255,255,255,0.92)' : 'rgba(236,246,255,0.72)');
        snowG.addColorStop(1, 'rgba(236,246,255,0)');
        ctx.fillStyle = snowG;
        ctx.beginPath(); ctx.ellipse(bx, by - 1, Math.max(5.5, tier.w * 0.11), 3.6, (bx / Math.max(1, tier.w)) * 0.25, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // 5. 3D Helical Golden Tinsel Garland + Warm Bokeh Fairy Lights
    ctx.save();
    ctx.strokeStyle = 'rgba(246,212,124,0.36)'; ctx.lineWidth = 1.7;
    ctx.beginPath();
    let started = false;
    for (let i = 0; i <= 72; i++) {
      const p = i / 72;
      const y = -32 - p * 174;
      const maxR = (1 - p * 0.88) * 78;
      const ang = p * Math.PI * 7.2 + tiltX * 0.32;
      if (Math.cos(ang) >= -0.15) {
        const x = Math.sin(ang) * maxR;
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      } else { started = false; }
    }
    ctx.stroke();

    for (let i = 0; i < 32; i++) {
      const p = (i + 0.5) / 32;
      const y = -34 - p * 172;
      const maxR = (1 - p * 0.88) * 77;
      const ang = p * Math.PI * 7.2 + tiltX * 0.32;
      const z = Math.cos(ang);
      if (z < -0.1) continue;
      const x = Math.sin(ang) * maxR;
      const depthAlpha = 0.45 + 0.55 * ((z + 0.1) / 1.1);
      const pulse = 0.62 + 0.38 * Math.sin(t * 3.4 + i * 1.15) + st.beatPulse * 0.22;
      const warm = i % 4 === 0 ? [255, 224, 150] : i % 4 === 1 ? [255, 198, 102] : i % 4 === 2 ? [255, 245, 214] : [255, 168, 120];
      const glowR = (7 + pulse * 6.2) * depthAlpha;
      const lg = ctx.createRadialGradient(x, y, 0.6, x, y, glowR);
      lg.addColorStop(0, `rgba(255,253,238,${Math.min(1, 0.95 * pulse * depthAlpha)})`);
      lg.addColorStop(0.35, `rgba(${warm[0]},${warm[1]},${warm[2]},${Math.min(0.85, 0.55 * pulse * depthAlpha)})`);
      lg.addColorStop(1, 'rgba(255,200,100,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.arc(x, y, glowR, 0, Math.PI * 2); ctx.fill();
      if (pulse > 0.88 && z > 0.4) drawHeroSparkleStar(ctx, x, y, 5.2, '#fff9e0', 0.72 * depthAlpha);
    }
    ctx.restore();

    // 6. Glossy 3D Glass Ornaments
    const ornaments = [
      { x: -46, y: -44, r: 7.4, c1: '#ff6b78', c2: '#b8182b', c3: '#520711' },
      { x:  42, y: -48, r: 7.2, c1: '#fff1b8', c2: '#dfa93f', c3: '#7a520e' },
      { x:  -6, y: -56, r: 6.8, c1: '#ffffff', c2: '#d9e3ee', c3: '#7a8da3' },
      { x: -34, y: -76, r: 6.8, c1: '#fff1b8', c2: '#dfa93f', c3: '#7a520e' },
      { x:  28, y: -80, r: 7.0, c1: '#ff6b78', c2: '#b8182b', c3: '#520711' },
      { x:   4, y: -96, r: 6.4, c1: '#8cc7ff', c2: '#2d6bb0', c3: '#102b4f' },
      { x: -24, y: -110, r: 6.2, c1: '#ff6b78', c2: '#b8182b', c3: '#520711' },
      { x:  24, y: -116, r: 6.0, c1: '#ffffff', c2: '#d9e3ee', c3: '#7a8da3' },
      { x: -12, y: -138, r: 5.5, c1: '#fff1b8', c2: '#dfa93f', c3: '#7a520e' },
      { x:  15, y: -144, r: 5.4, c1: '#ff6b78', c2: '#b8182b', c3: '#520711' },
      { x:  -4, y: -168, r: 4.8, c1: '#fff1b8', c2: '#dfa93f', c3: '#7a520e' },
      { x:  10, y: -176, r: 4.5, c1: '#8cc7ff', c2: '#2d6bb0', c3: '#102b4f' },
    ];
    for (const o of ornaments) {
      const ox = o.x + tiltX * 4.2, oy = o.y;
      ctx.fillStyle = '#e5be64'; ctx.fillRect(ox - 2, oy - o.r - 2.4, 4, 2.8);
      const og = ctx.createRadialGradient(ox - o.r * 0.34, oy - o.r * 0.34, o.r * 0.1, ox, oy, o.r);
      og.addColorStop(0, o.c1); og.addColorStop(0.55, o.c2); og.addColorStop(1, o.c3);
      ctx.fillStyle = og; ctx.beginPath(); ctx.arc(ox, oy, o.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.beginPath(); ctx.ellipse(ox - o.r * 0.32, oy - o.r * 0.34, o.r * 0.24, o.r * 0.14, -0.6, 0, Math.PI * 2); ctx.fill();
    }

    // 7. Radiant 3D Star of Bethlehem Topper
    const starPulse = 0.88 + 0.12 * Math.sin(t * 3.2) + st.beatPulse * 0.18;
    ctx.save();
    ctx.translate(tiltX * 2.5, -222);
    const sHalo = ctx.createRadialGradient(0, 0, 2, 0, 0, 44 * starPulse);
    sHalo.addColorStop(0, 'rgba(255,250,214,0.95)'); sHalo.addColorStop(0.32, 'rgba(252,210,108,0.42)'); sHalo.addColorStop(1, 'rgba(252,210,108,0)');
    ctx.fillStyle = sHalo; ctx.beginPath(); ctx.arc(0, 0, 44 * starPulse, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.rotate(t * 0.22);
    drawHeroSparkleStar(ctx, 0, 0, 24 * starPulse, 'rgba(255,244,194,0.55)', 0.7);
    ctx.restore();
    const starG = ctx.createRadialGradient(-3, -4, 1, 0, 0, 16);
    starG.addColorStop(0, '#ffffff'); starG.addColorStop(0.38, '#ffe999'); starG.addColorStop(0.85, '#df9f2e'); starG.addColorStop(1, '#9c6312');
    ctx.fillStyle = starG;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? 15.5 : 6.6;
      const px = Math.cos(ang) * rad, py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore(); // end sway

    // 8. Foreground 3D Luxury Wrapped Gift Boxes
    const fg = tiltX * 6.5;
    drawGift3D(ctx, -38 + fg, 4 - bounce * 0.6, 34, 26, 11, '#c82333', '#7a111d', '#e44252', '#f7d683', -0.03);
    drawGift3D(ctx,   2 + fg, 7 - bounce * 0.8, 30, 23, 10, '#1e6942', '#0f3f26', '#338d5c', '#f8dc8c', 0.01);
    drawGift3D(ctx,  40 + fg, 4 - bounce * 0.6, 28, 28, 10, '#f4ebd8', '#cfc2a8', '#fffaf0', '#b81d2c', 0.04);
    drawGift3D(ctx, -16 + fg, 12 - bounce, 22, 16, 8, '#e3b349', '#9c7119', '#f9d97e', '#b81d2c', -0.05);

    for (const mn of st.musicNotes) {
      ctx.save();
      ctx.globalAlpha = mn.life;
      ctx.font = `bold ${mn.size}px Georgia, serif`;
      ctx.fillStyle = isLight ? '#9a6b32' : '#ffe394';
      ctx.fillText(mn.sym, mn.x, mn.y);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawReindeer(ctx, rx, ry, t, isRudolph) {
    ctx.save();
    const gallop = Math.sin(t * 7.2);
    ctx.translate(rx, ry + gallop * 2.6);
    ctx.strokeStyle = '#6b452a'; ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(-8, 4); ctx.lineTo(-15 - gallop * 4.5, 13);
    ctx.moveTo(8, 4); ctx.lineTo(15 + gallop * 4.5, 12);
    ctx.stroke();

    const bg = ctx.createLinearGradient(-12, -4, 12, 6);
    bg.addColorStop(0, '#a37047'); bg.addColorStop(1, '#5d391e');
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.ellipse(0, 1, 13, 5.5, -0.08, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(11, -5, 4.5, 6.5, 0.35, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(16, -9, 5.5, 3.4, -0.1, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = '#dec498'; ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(13, -12); ctx.lineTo(10, -21);
    ctx.moveTo(11, -17); ctx.lineTo(7, -19);
    ctx.moveTo(15, -12); ctx.lineTo(16, -20);
    ctx.stroke();

    ctx.fillStyle = '#c82b38'; ctx.fillRect(8, -2, 6, 2.5);
    if (isRudolph) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ng = ctx.createRadialGradient(21, -9, 0.5, 21, -9, 11);
      ng.addColorStop(0, '#ff4d4d'); ng.addColorStop(0.45, 'rgba(255, 80, 60, 0.55)'); ng.addColorStop(1, 'rgba(255, 60, 40, 0)');
      ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(21, -9, 11, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawSantaAndReindeer(ctx, x, y, t, isLight) {
    ctx.save();
    ctx.translate(x, y + Math.sin(t * 3.8) * 4.5);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 22; i++) {
      const px = -10 - i * 7.5, py = 17 + Math.sin(t * 4.8 + i * 0.55) * 6;
      ctx.fillStyle = `rgba(255, 228, 148, ${(1 - i / 22) * (isLight ? 0.52 : 0.88)})`;
      ctx.beginPath(); ctx.arc(px, py, (1 - i / 22) * 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = '#e5c176'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-6, 29); ctx.lineTo(58, 29); ctx.quadraticCurveTo(70, 29, 72, 18); ctx.stroke();

    const slg = ctx.createLinearGradient(0, 6, 62, 26);
    slg.addColorStop(0, '#ab222e'); slg.addColorStop(1, '#580f16');
    ctx.fillStyle = slg;
    ctx.beginPath();
    ctx.moveTo(0, 7); ctx.quadraticCurveTo(6, 25, 19, 25); ctx.lineTo(50, 25);
    ctx.quadraticCurveTo(62, 25, 64, 12); ctx.lineTo(44, 15); ctx.quadraticCurveTo(28, 17, 16, 7);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ebd08e'; ctx.lineWidth = 1.6; ctx.stroke();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const lg = ctx.createRadialGradient(64, 12, 1, 64, 12, 14);
    lg.addColorStop(0, 'rgba(255,248,200,0.95)'); lg.addColorStop(0.5, 'rgba(255,196,86,0.45)'); lg.addColorStop(1, 'rgba(255,180,50,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(64, 12, 14, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#c89b4b'; ctx.beginPath(); ctx.arc(15, 10, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bd2532'; ctx.beginPath(); ctx.ellipse(33, 10, 9.5, 10.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff9f0'; ctx.beginPath(); ctx.arc(36, 1, 5.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f6d0b1'; ctx.beginPath(); ctx.arc(37, -3.5, 4.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#bd2532';
    ctx.beginPath(); ctx.moveTo(31, -5.5); ctx.quadraticCurveTo(36, -15, 43, -7.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff9f0'; ctx.beginPath(); ctx.arc(30, -9.5, 2.3, 0, Math.PI * 2); ctx.fill();

    ctx.strokeStyle = 'rgba(236, 204, 134, 0.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(44, 8); ctx.quadraticCurveTo(78, 15, 104, 12); ctx.lineTo(148, 9); ctx.lineTo(192, 6); ctx.stroke();

    drawReindeer(ctx, 104, 15, t, false);
    drawReindeer(ctx, 148, 12, t + 0.9, false);
    drawReindeer(ctx, 192, 9, t + 1.8, true);
    ctx.restore();
  }

  function drawGothicChapel(ctx, cx, baseY, sc, t, isLight) {
    ctx.save();
    ctx.translate(cx, baseY); ctx.scale(sc, sc);
    const wall = isLight ? '#d8cbb7' : '#26302d';
    const wallShade = isLight ? '#c2b29b' : '#19211f';
    const roof = isLight ? '#5c4b3b' : '#151c1a';

    ctx.fillStyle = wall; ctx.fillRect(-26, -42, 52, 42);
    ctx.fillStyle = wallShade; ctx.fillRect(6, -42, 20, 42);
    ctx.fillStyle = wall; ctx.fillRect(-13, -86, 26, 48);

    ctx.fillStyle = roof;
    ctx.beginPath(); ctx.moveTo(-17, -84); ctx.lineTo(0, -124); ctx.lineTo(17, -84); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(248,251,255,0.88)';
    ctx.beginPath(); ctx.moveTo(-15, -85); ctx.lineTo(0, -124); ctx.lineTo(5, -106); ctx.lineTo(-7, -86); ctx.closePath(); ctx.fill();

    ctx.strokeStyle = '#e8c474'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, -124); ctx.lineTo(0, -136); ctx.moveTo(-4, -132); ctx.lineTo(4, -132); ctx.stroke();

    ctx.fillStyle = roof;
    ctx.beginPath(); ctx.moveTo(-31, -40); ctx.lineTo(0, -64); ctx.lineTo(31, -40); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(248,251,255,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-30, -40); ctx.lineTo(0, -63); ctx.lineTo(30, -40); ctx.stroke();

    const flicker = 0.88 + 0.12 * Math.sin(t * 2.8) + st.beatPulse * 0.14;
    for (const [wx, wy, ww, wh] of [[-14, -22, 6, 12], [0, -24, 7, 15], [14, -22, 6, 12], [0, -68, 6, 12]]) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const wg = ctx.createRadialGradient(wx, wy, 1, wx, wy, 15 * flicker);
      wg.addColorStop(0, `rgba(255,232,162,${0.65 * flicker})`); wg.addColorStop(1, 'rgba(255,180,70,0)');
      ctx.fillStyle = wg; ctx.beginPath(); ctx.arc(wx, wy, 15 * flicker, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      ctx.fillStyle = `rgba(255, 224, 146, ${Math.min(1, 0.92 * flicker)})`;
      ctx.beginPath();
      ctx.arc(wx, wy - wh * 0.25, ww / 2, Math.PI, 0);
      ctx.lineTo(wx + ww / 2, wy + wh * 0.4); ctx.lineTo(wx - ww / 2, wy + wh * 0.4);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function drawCozyCottage(ctx, cx, baseY, sc, t, isLight) {
    ctx.save();
    ctx.translate(cx, baseY); ctx.scale(sc, sc);
    const wall = isLight ? '#d6c3a8' : '#2c241e';
    const timber = isLight ? '#8f7254' : '#423429';
    const roof = isLight ? '#6b3b34' : '#3a1f1e';

    ctx.fillStyle = isLight ? '#8c7a69' : '#3a3531';
    ctx.fillRect(14, -68, 10, 26);
    for (let i = 0; i < 4; i++) {
      const p = ((t * 0.45 + i * 0.25) % 1);
      ctx.fillStyle = isLight ? `rgba(180,170,158,${(1 - p) * 0.35})` : `rgba(230,238,245,${(1 - p) * 0.28})`;
      ctx.beginPath(); ctx.arc(19 + Math.sin(t + i) * 5 + p * 8, -72 - p * 30, 3.5 + p * 6, 0, Math.PI * 2); ctx.fill();
    }

    ctx.fillStyle = wall; ctx.fillRect(-28, -42, 56, 42);
    ctx.strokeStyle = timber; ctx.lineWidth = 1.6; ctx.strokeRect(-28, -42, 56, 42);

    ctx.fillStyle = roof;
    ctx.beginPath(); ctx.moveTo(-34, -40); ctx.lineTo(0, -72); ctx.lineTo(34, -40); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(248,251,255,0.92)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-33, -40); ctx.lineTo(0, -71); ctx.lineTo(33, -40); ctx.stroke();

    const gp = 0.86 + 0.14 * Math.sin(t * 2.2 + 1) + st.beatPulse * 0.14;
    for (const [wx, wy] of [[-14, -22], [14, -22]]) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const wg = ctx.createRadialGradient(wx, wy, 1, wx, wy, 18 * gp);
      wg.addColorStop(0, `rgba(255,222,138,${0.65 * gp})`); wg.addColorStop(1, 'rgba(255,170,55,0)');
      ctx.fillStyle = wg; ctx.beginPath(); ctx.arc(wx, wy, 18 * gp, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ffe091'; ctx.fillRect(wx - 6, wy - 6, 12, 12);
      ctx.strokeStyle = timber; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(wx, wy - 6); ctx.lineTo(wx, wy + 6); ctx.moveTo(wx - 6, wy); ctx.lineTo(wx + 6, wy); ctx.stroke();
    }

    ctx.fillStyle = '#5c341f';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-5, -20, 10, 20, [5, 5, 0, 0]); else ctx.rect(-5, -20, 10, 20);
    ctx.fill();
    ctx.strokeStyle = '#2d6e4a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -12, 3, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawVintageLamp(ctx, x, baseY, t, isLight) {
    ctx.save();
    ctx.translate(x, baseY);
    ctx.strokeStyle = isLight ? '#3d342a' : '#2a2d2b'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -54); ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(-3.5, -62, 7, 9);
    ctx.fillStyle = isLight ? '#3d342a' : '#2a2d2b';
    ctx.beginPath(); ctx.moveTo(-6, -62); ctx.lineTo(0, -68); ctx.lineTo(6, -62); ctx.closePath(); ctx.fill();
    const p = 0.88 + 0.12 * Math.sin(t * 3.2);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, -58, 1, 0, -58, 25 * p);
    g.addColorStop(0, `rgba(255,244,196,${0.85 * p})`); g.addColorStop(0.45, `rgba(255,196,86,${0.32 * p})`); g.addColorStop(1, 'rgba(255,180,50,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, -58, 25 * p, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function drawTopStockingsGarland(ctx, w, t, fgShift) {
    ctx.save();
    ctx.strokeStyle = '#184430'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, 6); ctx.quadraticCurveTo(w * 0.5 + fgShift * 0.4, 22, w + 8, 6); ctx.stroke();
    ctx.strokeStyle = 'rgba(244,249,255,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([4, 7]);
    ctx.beginPath(); ctx.moveTo(4, 5); ctx.quadraticCurveTo(w * 0.5 + fgShift * 0.4, 19, w - 4, 5); ctx.stroke();
    ctx.setLineDash([]);

    const stockings = [
      { fx: 0.16, col: '#9c202b', cuff: '#faf5eb', heel: '#d6ae64' },
      { fx: 0.50, col: '#1f523b', cuff: '#faf5eb', heel: '#c8343f' },
      { fx: 0.84, col: '#b3833a', cuff: '#faf5eb', heel: '#8c1d27' }
    ];
    stockings.forEach((sk, idx) => {
      const sx = w * sk.fx + fgShift * 0.6;
      const u = sk.fx;
      const sy = (1 - u) * (1 - u) * 6 + 2 * (1 - u) * u * 22 + u * u * 6;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.sin(t * 1.8 + idx * 1.5) * 0.08);
      ctx.fillStyle = sk.col;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-6, 4, 12, 17, 3); else ctx.rect(-6, 4, 12, 17);
      ctx.fill();
      ctx.beginPath(); ctx.ellipse(2, 21, 9, 5.2, 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = sk.heel; ctx.beginPath(); ctx.arc(8.2, 21.5, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = sk.cuff;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-7.5, 0, 15, 6, 3); else ctx.rect(-7.5, 0, 15, 6);
      ctx.fill();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const lp = 0.7 + 0.3 * Math.sin(t * 2.8 + idx);
      const lg = ctx.createRadialGradient(0, -2, 0.5, 0, -2, 9 * lp);
      lg.addColorStop(0, `rgba(255,248,206,${0.9 * lp})`); lg.addColorStop(1, 'rgba(255,190,70,0)');
      ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(0, -2, 9 * lp, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.restore();
    });
    ctx.restore();
  }

  function drawFairyGarland(ctx, w, t, isLight) {
    ctx.save();
    ctx.strokeStyle = isLight ? 'rgba(92, 72, 48, 0.32)' : 'rgba(218, 194, 152, 0.25)';
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(0, 6);
    for (let x = 0; x <= w; x += 22) ctx.lineTo(x, Math.sin((x / w) * Math.PI * 3) * 10 + 13);
    ctx.stroke();

    const count = Math.max(8, Math.floor(w / 46));
    for (let i = 1; i < count; i++) {
      const bx = (i / count) * w;
      const by = Math.sin((bx / w) * Math.PI * 3) * 10 + 15;
      const pulse = 0.62 + 0.38 * Math.sin(t * 2.5 + i * 0.9) + st.beatPulse * 0.2;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(bx, by, 1, bx, by, 13 * pulse);
      g.addColorStop(0, `rgba(255, 248, 206, ${Math.min(1, 0.92 * pulse)})`);
      g.addColorStop(0.42, `rgba(255, 196, 90, ${Math.min(0.75, 0.44 * pulse)})`);
      g.addColorStop(1, 'rgba(255, 175, 50, 0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, 13 * pulse, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawWidgetVillage(ctx, w, h, t, tiltX, isLight) {
    const bgShift = -tiltX * 5;
    const fgShift = tiltX * 4;

    const mx = w * 0.72 + bgShift * 0.6, my = h * 0.26;
    const mg = ctx.createRadialGradient(mx, my, 4, mx, my, 68);
    mg.addColorStop(0, isLight ? 'rgba(255,248,224,0.92)' : 'rgba(255,244,208,0.68)');
    mg.addColorStop(0.35, isLight ? 'rgba(225,186,118,0.28)' : 'rgba(218,176,104,0.22)');
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, my, 68, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = isLight ? 'rgba(255,248,224,0.95)' : 'rgba(255,246,216,0.88)';
    ctx.beginPath(); ctx.arc(mx, my, 15, 0, Math.PI * 2); ctx.fill();

    if (!isLight) {
      for (let s = 0; s < 14; s++) {
        const sx = ((s * 67 + 13) % 92) / 100 * w + bgShift * 0.4;
        const sy = ((s * 41 + 19) % 44) / 100 * h + 26;
        ctx.fillStyle = `rgba(255,246,218,${0.22 + 0.55 * Math.abs(Math.sin(t * 1.6 + s))})`;
        ctx.beginPath(); ctx.arc(sx, sy, s % 3 === 0 ? 1.3 : 0.85, 0, Math.PI * 2); ctx.fill();
      }
    }

    const miniX = ((t * 20) % (w + 140)) - 70;
    ctx.save();
    ctx.translate(miniX, my - 2 + Math.sin(t * 2.5) * 3.5);
    ctx.scale(0.32, 0.32);
    drawSantaAndReindeer(ctx, 0, 0, t + 0.5, isLight);
    ctx.restore();

    const groundY = h - 30;
    ctx.fillStyle = isLight ? 'rgba(232,220,200,0.72)' : 'rgba(130,158,184,0.10)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.quadraticCurveTo(w * 0.28 + bgShift, groundY - 28, w * 0.56 + bgShift, groundY - 10);
    ctx.quadraticCurveTo(w * 0.82 + bgShift, groundY - 24, w, groundY - 8);
    ctx.lineTo(w, h); ctx.closePath(); ctx.fill();

    drawGothicChapel(ctx, w * 0.17 + bgShift, groundY - 2, Math.min(0.84, w / 285), t, isLight);
    drawCozyCottage(ctx, w * 0.83 + bgShift, groundY, Math.min(0.84, w / 285), t, isLight);

    const bankGrad = ctx.createLinearGradient(0, groundY - 8, 0, h);
    bankGrad.addColorStop(0, isLight ? 'rgba(255,253,249,0.92)' : 'rgba(148,176,204,0.14)');
    bankGrad.addColorStop(1, isLight ? 'rgba(236,226,210,0.95)' : 'rgba(14,20,17,0.86)');
    ctx.fillStyle = bankGrad;
    ctx.beginPath(); ctx.moveTo(0, h); ctx.quadraticCurveTo(w * 0.5, groundY - 14, w, groundY + 4); ctx.lineTo(w, h); ctx.closePath(); ctx.fill();

    drawVintageLamp(ctx, w * 0.25 + tiltX * 2, groundY + 6, t, isLight);
    drawRealisticChristmasTree(ctx, w * 0.5, h - 18, Math.min(0.86, Math.min(w / 260, h / 275)), t + 1.1, tiltX * 1.2, isLight);
    drawTopStockingsGarland(ctx, w, t, fgShift);

    for (const wf of widgetFlakes) {
      wf.y += wf.vy;
      if (wf.y > 1) { wf.y = 0; wf.x = Math.random(); }
      ctx.fillStyle = isLight ? 'rgba(180,158,125,0.48)' : 'rgba(246,250,255,0.62)';
      ctx.beginPath(); ctx.arc(wf.x * w + Math.sin(t + wf.y * 8) * 5, wf.y * h, wf.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  function mountCanvases() {
    if (!isChristmasActive()) {
      document.querySelectorAll('.xmas-hero-canvas,.xmas-widget-canvas,.xmas-hotspot-tree,.xmas-hotspot-gift').forEach(el => el.remove());
      st.heroCanvas = null; st.heroCtx = null; st.widgetPairs = [];
      return;
    }
    const isPhone = window.innerWidth <= 767;
    const hero = document.querySelector('.hero');
    if (isPhone) {
      // On phones, keep ONLY 1 unified 3D Christmas Village seamlessly integrated below Hero (no duplicate tree!)
      document.querySelectorAll('.xmas-hero-canvas,.xmas-hotspot-tree,.xmas-hotspot-gift').forEach(el => el.remove());
      st.heroCanvas = null;
      st.heroCtx = null;
    } else if (hero && !hero.querySelector('.xmas-hero-canvas')) {
      const c = document.createElement('canvas');
      c.className = 'xmas-hero-canvas';
      c.setAttribute('aria-hidden', 'true');
      hero.insertBefore(c, hero.firstChild);

      const treeBtn = document.createElement('button');
      treeBtn.type = 'button';
      treeBtn.className = 'xmas-hotspot-tree';
      treeBtn.title = 'Bấm vào Ông Già Noel & Người Tuyết 3D để phát / tắt nhạc Giáng Sinh';
      treeBtn.setAttribute('aria-label', 'Bấm vào Ông Già Noel và Người Tuyết 3D để phát nhạc Giáng Sinh');
      treeBtn.addEventListener('click', toggleTreeMusic);
      hero.appendChild(treeBtn);

      const giftBtn = document.createElement('button');
      giftBtn.type = 'button';
      giftBtn.className = 'xmas-hotspot-gift';
      giftBtn.title = 'Bấm vào Hộp Quà Giáng Sinh để nhận lời chúc';
      giftBtn.setAttribute('aria-label', 'Mở hộp quà Giáng Sinh');
      giftBtn.addEventListener('click', triggerGiftSurprise);
      hero.appendChild(giftBtn);
    }
    if (!isPhone) {
      st.heroCanvas = hero?.querySelector('.xmas-hero-canvas') || null;
      st.heroCtx = st.heroCanvas ? st.heroCanvas.getContext('2d') : null;
    }

    st.widgetPairs = [];
    document.querySelectorAll('.season-stage-widget .season-stage-box').forEach(stageBox => {
      let wc = stageBox.querySelector('.xmas-widget-canvas');
      if (!wc) {
        wc = document.createElement('canvas');
        wc.className = 'xmas-widget-canvas';
        wc.title = 'Bấm vào Cây Thông để phát / tắt nhạc Giáng Sinh · Bấm hộp quà nhận Xu';
        wc.addEventListener('click', e => {
          const r = wc.getBoundingClientRect();
          const relY = (e.clientY - r.top) / Math.max(1, r.height);
          const relX = (e.clientX - r.left) / Math.max(1, r.width);
          if (relY > 0.78 && relX > 0.28 && relX < 0.72) triggerGiftSurprise();
          else toggleTreeMusic();
        });
        stageBox.insertBefore(wc, stageBox.firstChild);
      }
      const wctx = wc.getContext('2d');
      if (wctx) st.widgetPairs.push({ canvas: wc, ctx: wctx, w: 0, h: 0, visible: true });
    });

    document.querySelectorAll('.season-stage-widget .season-stage-badge').forEach(badge => {
      if (!badge.dataset.xmasBound) {
        badge.dataset.xmasBound = '1';
        badge.style.cursor = 'pointer';
        badge.addEventListener('click', toggleTreeMusic);
      }
    });
    updateTreeBadge();
    observeVisibility();
    resizeCanvases();
  }

  let io = null;
  function observeVisibility() {
    if (io) { try { io.disconnect(); } catch {} io = null; }
    if (typeof IntersectionObserver !== 'function') return;
    io = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (st.heroCanvas && entry.target === st.heroCanvas.parentElement) {
          st.heroSize.visible = entry.isIntersecting;
        }
        for (const pair of st.widgetPairs) {
          if (entry.target === pair.canvas.parentElement) {
            pair.visible = entry.isIntersecting;
          }
        }
      }
    }, { rootMargin: '60px 0px' });
    if (st.heroCanvas?.parentElement) io.observe(st.heroCanvas.parentElement);
    for (const pair of st.widgetPairs) {
      if (pair.canvas.parentElement) io.observe(pair.canvas.parentElement);
    }
  }

  function resizeCanvases() {
    // Cap DPR at 1.5 to cut GPU fill-rate by ~44% on Retina screens while staying crisp
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (st.heroCanvas && st.heroCtx && st.heroCanvas.parentElement) {
      const r = st.heroCanvas.parentElement.getBoundingClientRect();
      st.heroSize.w = r.width;
      st.heroSize.h = r.height;
      if (r.width > 40 && r.height > 40) {
        st.heroCanvas.width = Math.round(r.width * dpr);
        st.heroCanvas.height = Math.round(r.height * dpr);
        st.heroCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
    for (const pair of st.widgetPairs) {
      if (!pair.canvas.parentElement) continue;
      const r = pair.canvas.parentElement.getBoundingClientRect();
      pair.w = r.width;
      pair.h = r.height;
      if (r.width > 40 && r.height > 40) {
        pair.canvas.width = Math.round(r.width * dpr);
        pair.canvas.height = Math.round(r.height * dpr);
        pair.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
  }

  let scrollPauseUntil = 0;
  window.addEventListener('scroll', () => {
    // Pause canvas repaints during active scroll on BOTH Desktop and Mobile for silky 60 FPS scrolling
    scrollPauseUntil = performance.now() + 130;
  }, { passive: true });

  function drawHeroSparkleStar(ctx, x, y, r, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r : r * 0.34;
      const px = x + Math.cos(ang) * rad;
      const py = y + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHeroSantaAndSnowman(ctx, cx, baseY, sc, t, tilt, light) {
    ctx.save();
    ctx.translate(cx, baseY);
    ctx.scale(sc, sc);

    const bobSanta = Math.sin(t * 2.1) * 2.2;
    const bobSnow = Math.sin(t * 2.4 + 1.1) * 1.8;
    const pxBack = tilt * -5;
    const pxMid = tilt * 4;
    const pxFore = tilt * 9;

    // 1. Soft snowy winter hill base & contact shadows
    ctx.save();
    ctx.translate(pxBack, 0);
    const hillGrad = ctx.createRadialGradient(0, -14, 18, 0, 12, 128);
    hillGrad.addColorStop(0, light ? 'rgba(255,255,255,0.96)' : 'rgba(226,240,255,0.24)');
    hillGrad.addColorStop(0.65, light ? 'rgba(222,233,245,0.68)' : 'rgba(155,192,228,0.11)');
    hillGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hillGrad;
    ctx.beginPath();
    ctx.ellipse(0, 6, 122, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = light ? 'rgba(42,56,74,0.16)' : 'rgba(0,0,0,0.42)';
    ctx.beginPath(); ctx.ellipse(-34, 4, 34, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(42, 6, 30, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 2. Warm golden winter lantern aura
    const flicker = 0.88 + 0.12 * Math.sin(t * 6.5) * Math.cos(t * 3.1);
    const halo = ctx.createRadialGradient(pxMid + 2, -96 + bobSanta, 4, pxMid + 2, -96 + bobSanta, 116);
    halo.addColorStop(0, `rgba(255, 224, 138, ${0.42 * flicker})`);
    halo.addColorStop(0.45, `rgba(242, 178, 78, ${0.16 * flicker})`);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(pxMid + 2, -96 + bobSanta, 116, 0, Math.PI * 2); ctx.fill();

    // 3. 3D Volumetric Santa Claus
    ctx.save();
    ctx.translate(-34 + pxMid, bobSanta);
    ctx.fillStyle = '#1b1d20';
    ctx.beginPath(); ctx.ellipse(-13, 0, 11, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(13, 0, 11, 6.5, 0, 0, Math.PI * 2); ctx.fill();

    const coatG = ctx.createRadialGradient(-10, -56, 6, 0, -48, 48);
    coatG.addColorStop(0, '#ef4747');
    coatG.addColorStop(0.55, '#b91c2b');
    coatG.addColorStop(1, '#680c17');
    ctx.fillStyle = coatG;
    ctx.beginPath();
    ctx.moveTo(-32, -8);
    ctx.bezierCurveTo(-36, -54, -22, -86, 0, -88);
    ctx.bezierCurveTo(24, -86, 36, -54, 32, -8);
    ctx.closePath();
    ctx.fill();

    const furG = ctx.createLinearGradient(0, -16, 0, -2);
    furG.addColorStop(0, '#ffffff');
    furG.addColorStop(1, '#d8e2ec');
    ctx.fillStyle = furG;
    ctx.beginPath(); ctx.roundRect(-34, -15, 68, 13, 7); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-5, -76, 10, 62, 5); ctx.fill();

    ctx.fillStyle = '#201a17';
    ctx.beginPath(); ctx.roundRect(-32, -46, 64, 11, 4); ctx.fill();
    const goldG = ctx.createLinearGradient(-8, -48, 8, -33);
    goldG.addColorStop(0, '#fff2b2');
    goldG.addColorStop(0.5, '#e2b24c');
    goldG.addColorStop(1, '#9c6e1c');
    ctx.strokeStyle = goldG;
    ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.roundRect(-8, -47, 16, 13, 3); ctx.stroke();

    // Waving left arm
    ctx.save();
    ctx.translate(-26, -70);
    ctx.rotate(-0.55 + Math.sin(t * 2.8) * 0.18);
    ctx.fillStyle = '#b91c2b';
    ctx.beginPath(); ctx.roundRect(-24, -7, 26, 14, 7); ctx.fill();
    ctx.fillStyle = '#f4f7fb';
    ctx.beginPath(); ctx.roundRect(-27, -8, 8, 16, 4); ctx.fill();
    ctx.fillStyle = '#275a3e';
    ctx.beginPath(); ctx.arc(-30, 0, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // Right arm holding glowing lantern
    ctx.save();
    ctx.translate(25, -68);
    ctx.rotate(0.12 + Math.sin(t * 2.1) * 0.05);
    ctx.fillStyle = '#c42130';
    ctx.beginPath(); ctx.roundRect(0, -6, 22, 13, 6); ctx.fill();
    ctx.fillStyle = '#f4f7fb';
    ctx.beginPath(); ctx.roundRect(17, -7, 7, 15, 4); ctx.fill();
    ctx.fillStyle = '#275a3e';
    ctx.beginPath(); ctx.arc(26, 0, 7, 0, Math.PI * 2); ctx.fill();

    ctx.save();
    ctx.translate(27, 4);
    ctx.rotate(Math.sin(t * 2.6) * 0.12);
    ctx.strokeStyle = '#d9ac50'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 10); ctx.stroke();
    const lGlow = ctx.createRadialGradient(0, 21, 2, 0, 21, 26);
    lGlow.addColorStop(0, `rgba(255,244,185,${0.95 * flicker})`);
    lGlow.addColorStop(0.5, `rgba(255,190,82,${0.4 * flicker})`);
    lGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = lGlow;
    ctx.beginPath(); ctx.arc(0, 21, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3b2b18';
    ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(0, 7); ctx.lineTo(8, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff3b8';
    ctx.beginPath(); ctx.roundRect(-6.5, 12, 13, 16, 3); ctx.fill();
    ctx.strokeStyle = '#6c4d24'; ctx.lineWidth = 1.6;
    ctx.strokeRect(-6.5, 12, 13, 16);
    ctx.fillStyle = '#3b2b18';
    ctx.beginPath(); ctx.roundRect(-8, 28, 16, 4, 2); ctx.fill();
    ctx.restore();
    ctx.restore();

    // Head, rosy cheeks, beard, hat
    const faceG = ctx.createRadialGradient(-4, -104, 3, 0, -100, 22);
    faceG.addColorStop(0, '#ffe3cb');
    faceG.addColorStop(0.7, '#f2bfa0');
    faceG.addColorStop(1, '#cf9170');
    ctx.fillStyle = faceG;
    ctx.beginPath(); ctx.arc(0, -100, 20, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = 'rgba(235, 108, 112, 0.36)';
    ctx.beginPath(); ctx.ellipse(-9, -98, 4.5, 2.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9, -98, 4.5, 2.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1f2328';
    ctx.beginPath(); ctx.arc(-6.5, -103, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(6.5, -103, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-7.2, -103.8, 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(5.8, -103.8, 0.8, 0, Math.PI * 2); ctx.fill();

    const beardG = ctx.createRadialGradient(-3, -84, 4, 0, -80, 28);
    beardG.addColorStop(0, '#ffffff');
    beardG.addColorStop(0.7, '#edf2f8');
    beardG.addColorStop(1, '#c8d4e3');
    ctx.fillStyle = beardG;
    ctx.beginPath();
    ctx.moveTo(-20, -96);
    ctx.bezierCurveTo(-24, -74, -12, -62, 0, -60);
    ctx.bezierCurveTo(12, -62, 24, -74, 20, -96);
    ctx.quadraticCurveTo(0, -88, -20, -96);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(-7, -92, 8.5, 4.2, -0.18, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(7, -92, 8.5, 4.2, 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e58e7c';
    ctx.beginPath(); ctx.arc(0, -96, 3.8, 0, Math.PI * 2); ctx.fill();

    const hatG = ctx.createLinearGradient(-16, -138, 18, -112);
    hatG.addColorStop(0, '#ef4747');
    hatG.addColorStop(1, '#991522');
    ctx.fillStyle = hatG;
    ctx.beginPath();
    ctx.moveTo(-21, -112);
    ctx.quadraticCurveTo(-8, -145, 16, -136);
    ctx.quadraticCurveTo(26, -132, 24, -118);
    ctx.quadraticCurveTo(12, -122, 18, -112);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fbff';
    ctx.beginPath(); ctx.roundRect(-23, -118, 46, 11, 6); ctx.fill();
    const pomG = ctx.createRadialGradient(23, -119, 1, 25, -117, 7);
    pomG.addColorStop(0, '#fff');
    pomG.addColorStop(1, '#cfd9e6');
    ctx.fillStyle = pomG;
    ctx.beginPath(); ctx.arc(25, -117, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 4. 3D Porcelain Snowman
    ctx.save();
    ctx.translate(42 + pxMid, bobSnow);
    const snowSphere = (x, y, r) => {
      const g = ctx.createRadialGradient(x - r * 0.36, y - r * 0.25, r * 0.12, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#eef5fc');
      g.addColorStop(0.85, '#cde0f2');
      g.addColorStop(1, '#9fb9d4');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      const bounce = ctx.createRadialGradient(x - r * 0.8, y, 2, x - r * 0.6, y, r * 0.9);
      bounce.addColorStop(0, `rgba(255, 218, 128, ${0.34 * flicker})`);
      bounce.addColorStop(1, 'rgba(255, 218, 128, 0)');
      ctx.fillStyle = bounce;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    };
    snowSphere(0, -24, 27);
    snowSphere(0, -60, 21);
    snowSphere(0, -90, 15.5);

    ctx.fillStyle = '#252a30';
    ctx.beginPath(); ctx.arc(0, -64, 2.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -54, 2.3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -34, 2.4, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = '#b91c2b';
    ctx.beginPath(); ctx.roundRect(-17, -79, 34, 9, 4.5); ctx.fill();
    ctx.fillStyle = '#e8c166';
    ctx.fillRect(-10, -79, 3.5, 9);
    ctx.fillRect(5, -79, 3.5, 9);
    ctx.save();
    ctx.translate(10, -74);
    ctx.rotate(0.18 + Math.sin(t * 3.4) * 0.14);
    ctx.fillStyle = '#b91c2b';
    ctx.beginPath(); ctx.roundRect(-3, 0, 9, 24, 4); ctx.fill();
    ctx.fillStyle = '#e8c166';
    ctx.fillRect(-3, 15, 9, 3.5);
    ctx.restore();

    ctx.strokeStyle = '#5c3c24'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-19, -62); ctx.lineTo(-34, -74); ctx.lineTo(-39, -79); ctx.moveTo(-34, -74); ctx.lineTo(-40, -71); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(19, -62); ctx.lineTo(35, -72 + Math.sin(t * 2.4) * 2); ctx.lineTo(40, -77); ctx.stroke();

    ctx.fillStyle = '#1e2227';
    ctx.beginPath(); ctx.arc(-5, -93, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(5, -93, 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(235,120,126,0.34)';
    ctx.beginPath(); ctx.ellipse(-8.5, -89, 3.2, 2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(8.5, -89, 3.2, 2, 0, 0, Math.PI * 2); ctx.fill();
    const noseG = ctx.createLinearGradient(0, -90, 14, -87);
    noseG.addColorStop(0, '#ff9838');
    noseG.addColorStop(1, '#d95716');
    ctx.fillStyle = noseG;
    ctx.beginPath(); ctx.moveTo(0, -91.5); ctx.lineTo(14, -88.5); ctx.lineTo(0, -86.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#252a30';
    [-5, -2.5, 0, 2.5, 5].forEach((dx, i) => {
      ctx.beginPath(); ctx.arc(dx, -84 + Math.abs(i - 2) * -0.9, 1.1, 0, Math.PI * 2); ctx.fill();
    });

    ctx.save();
    ctx.translate(0, -104);
    ctx.rotate(-0.08);
    const topHatG = ctx.createLinearGradient(-13, -24, 13, 0);
    topHatG.addColorStop(0, '#3e4652');
    topHatG.addColorStop(0.5, '#1d2229');
    topHatG.addColorStop(1, '#101318');
    ctx.fillStyle = topHatG;
    ctx.beginPath(); ctx.ellipse(0, 0, 20, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-12, -23, 24, 23, 4); ctx.fill();
    ctx.fillStyle = '#c82433';
    ctx.fillRect(-12, -6, 24, 4.5);
    ctx.fillStyle = '#2d7a47';
    ctx.beginPath(); ctx.ellipse(8, -6, 5, 2.5, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff4d5a';
    ctx.beginPath(); ctx.arc(10, -5, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.restore();

    // 5. Foreground 3D Gift Boxes (parallax layer)
    ctx.save();
    ctx.translate(pxFore, 0);
    ctx.fillStyle = '#b91c2b';
    ctx.beginPath(); ctx.roundRect(-78, -22, 24, 22, 4); ctx.fill();
    ctx.fillStyle = '#e8c166';
    ctx.fillRect(-68, -22, 4, 22); ctx.fillRect(-78, -13, 24, 4);
    ctx.fillStyle = '#245c3e';
    ctx.beginPath(); ctx.roundRect(0, -17, 20, 17, 3.5); ctx.fill();
    ctx.fillStyle = '#f2cf78';
    ctx.fillRect(8.5, -17, 3, 17); ctx.fillRect(0, -10, 20, 3);
    ctx.restore();

    // Twinkling winter stars
    drawHeroSparkleStar(ctx, -68 + pxBack, -134, 5.5, '#ffeaa7', 0.55 + 0.4 * Math.sin(t * 2.7));
    drawHeroSparkleStar(ctx, 64 + pxBack, -138, 4.8, '#ffffff', 0.5 + 0.45 * Math.cos(t * 2.2));
    drawHeroSparkleStar(ctx, 4 + pxMid, -150, 6.2, '#f8d47c', 0.45 + 0.45 * Math.sin(t * 3.1 + 1));

    ctx.restore();
  }

  function loop(now) {
    if (!isChristmasActive()) { st.raf = 0; return; }
    st.raf = requestAnimationFrame(loop);
    if (document.hidden || document.querySelector('#reader[open]')) return;
    if (now < scrollPauseUntil) return;
    const minFrameMs = window.innerWidth <= 767 ? 56 : 42; // 18 FPS mobile, 24 FPS desktop — smooth & cool GPU
    if (now - st.lastFrame < minFrameMs) return;
    st.lastFrame = now;

    const t = (now - st.t0) / 1000;
    const tiltX = (st.mouseX - 0.5) * 2;
    const light = isLightTheme();
    if (st.giftBurst > 0) st.giftBurst = Math.max(0, st.giftBurst - 0.045);
    if (st.beatPulse > 0) st.beatPulse = Math.max(0, st.beatPulse - 0.08);

    for (let i = st.musicNotes.length - 1; i >= 0; i--) {
      const mn = st.musicNotes[i];
      mn.y += mn.vy * 1.6; mn.x += mn.vx + Math.sin(t * 3 + i) * 0.45; mn.life -= 0.018;
      if (mn.life <= 0) st.musicNotes.splice(i, 1);
    }

    if (st.heroCanvas && st.heroCtx && st.heroCanvas.isConnected && st.heroSize.visible) {
      const hw = st.heroSize.w;
      const hh = st.heroSize.h;
      if (hw > 40 && hh > 40) {
        const ctx = st.heroCtx;
        ctx.clearRect(0, 0, hw, hh);

        const moon = ctx.createRadialGradient(hw * 0.85, hh * 0.24, 6, hw * 0.85, hh * 0.24, 96);
        moon.addColorStop(0, light ? 'rgba(255,248,224,0.88)' : 'rgba(255,244,208,0.52)');
        moon.addColorStop(0.35, 'rgba(220,180,110,0.18)');
        moon.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = moon; ctx.beginPath(); ctx.arc(hw * 0.85, hh * 0.24, 96, 0, Math.PI * 2); ctx.fill();

        if (!light) {
          for (let s = 0; s < 18; s++) {
            const sx = ((s * 97) % 100) / 100 * hw, sy = ((s * 53) % 45) / 100 * hh + 16;
            ctx.fillStyle = `rgba(255,246,218,${0.22 + 0.52 * Math.abs(Math.sin(t * 1.4 + s))})`;
            ctx.beginPath(); ctx.arc(sx, sy, s % 3 === 0 ? 1.4 : 0.85, 0, Math.PI * 2); ctx.fill();
          }
        }

        drawFairyGarland(ctx, hw, t, light);

        st.santa.x += st.santa.speed;
        if (st.santa.x > hw + 220) st.santa.x = -280;
        const santaScale = hw < 520 ? 0.58 : 0.72;
        ctx.save();
        ctx.translate(st.santa.x, st.santa.yBase);
        ctx.scale(santaScale, santaScale);
        drawSantaAndReindeer(ctx, 0, 0, t, light);
        ctx.restore();

        const treeScale = hw < 520 ? 0.56 : Math.min(0.92, Math.max(0.72, hh / 365));
        const duoScale = hw < 520 ? 0.54 : Math.min(0.84, Math.max(0.68, hh / 410));
        drawRealisticChristmasTree(ctx, hw - (hw < 520 ? 58 : 78), hh - 18, treeScale, t, tiltX, light);
        drawHeroSantaAndSnowman(ctx, hw - (hw < 520 ? 128 : 178), hh - 14, duoScale, t, tiltX, light);

        for (let i = st.sparkles.length - 1; i >= 0; i--) {
          const sp = st.sparkles[i];
          sp.x += sp.vx; sp.y += sp.vy; sp.vy += 0.08; sp.life -= 0.022;
          if (sp.life <= 0) { st.sparkles.splice(i, 1); continue; }
          ctx.globalAlpha = sp.life; ctx.fillStyle = sp.c;
          ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    for (const pair of st.widgetPairs) {
      if (!pair.canvas.isConnected || !pair.visible) continue;
      const ww = pair.w;
      const wh = pair.h;
      if (ww > 40 && wh > 40) {
        pair.ctx.clearRect(0, 0, ww, wh);
        drawWidgetVillage(pair.ctx, ww, wh, t, tiltX, light);
      }
    }
  }

  function sync() {
    if (!isChristmasActive()) {
      stopMusicBox();
      mountCanvases();
      if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; }
      return;
    }
    mountCanvases();
    if (!st.raf) st.raf = requestAnimationFrame(loop);
  }

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    if (!isChristmasActive()) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const isPhone = window.innerWidth <= 767;
      if ((isPhone && st.heroCanvas) || (!isPhone && !st.heroCanvas)) mountCanvases();
      else resizeCanvases();
    }, 100);
  }, { passive: true });
  window.addEventListener('pointermove', e => {
    if (!isChristmasActive()) return;
    st.mouseX = e.clientX / Math.max(1, window.innerWidth);
    st.mouseY = e.clientY / Math.max(1, window.innerHeight);
  }, { passive: true });

  window.LowfChristmas3D = { sync, toggleTreeMusic, triggerGiftSurprise, updateTreeBadge, stopMusicBox };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(sync, 250));
  else setTimeout(sync, 250);
})();
