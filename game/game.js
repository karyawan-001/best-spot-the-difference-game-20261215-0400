'use strict';
/*
 * Twin Pictures — a spot-the-difference game.
 *
 * Two near-identical hand-drawn pictures sit side by side. Click either
 * picture where they differ: a correct click rings the difference on BOTH
 * pictures, a wrong click costs points and time. Three scenes (harbor,
 * market, bakery) hold 8, 9 and 10 differences. Hints pulse one unfound
 * difference, three per scene. Finish a scene for a star rating, then move
 * on to the next.
 *
 * Controls: mouse / touch to mark · H hint · R restart scene ·
 * N next scene · 1–3 jump to a scene · P or Esc pause.
 *
 * This file is the whole game shell: state, input rules and the canvas
 * renderer for the chrome (header, framed panels, HUD, markers, overlays).
 * The pictures themselves are painted by scenes.js. The renderer is a pure
 * function of (state, now), which is also how the screenshots are produced.
 */
const TwinGame = (() => {
  const Scenes = (typeof TwinScenes !== 'undefined')
    ? TwinScenes
    : (typeof require !== 'undefined' ? require('./scenes.js') : null);
  const { rr, circ, ell, poly, seg, sparkle } = Scenes.helpers;

  const W = 1280;
  const H = 720;
  const PANEL_Y = 92;
  const PANEL_X = [34, 686];            // left / right picture origins
  const PW = Scenes.PW;                 // 560
  const PH = Scenes.PH;                 // 452
  const HINTS_PER_SCENE = 3;
  const WRONG_TIME_PENALTY = 5;         // seconds added per wrong click
  const WRONG_SCORE_PENALTY = 40;
  const FOUND_POINTS = 150;
  const FONT = '"Trebuchet MS", "Segoe UI", Verdana, "DejaVu Sans", sans-serif';
  const SERIF = 'Georgia, "Times New Roman", "DejaVu Serif", serif';

  /* ------------------------------------------------------------ state */
  function createState(now) {
    const state = {
      level: 0,
      found: [],               // boolean per difference of current scene
      foundAt: [],             // timestamp each was found (marker pop-in)
      mistakes: 0,
      hintsLeft: HINTS_PER_SCENE,
      hintId: null,
      hintUntil: 0,
      score: 0,
      sceneScore: 0,
      startedAt: now,
      elapsedBase: 0,          // seconds banked before a pause
      penaltySeconds: 0,
      paused: false,
      won: false,
      wonAt: 0,
      wrong: null,             // {x, y, panel, until} red-X flash
      shakeUntil: 0,
      message: 'Click either picture where the two differ.',
      hover: null,             // id of hovered button
      completed: [false, false, false],
      stars: [0, 0, 0],
    };
    startLevel(state, 0, now, true);
    return state;
  }

  function scene(state) { return Scenes.SCENES[state.level]; }
  function foundCount(state) { return state.found.filter(Boolean).length; }
  function remaining(state) { return scene(state).diffs.length - foundCount(state); }

  function startLevel(state, level, now, keepScore) {
    state.level = Math.max(0, Math.min(Scenes.SCENES.length - 1, level));
    const n = scene(state).diffs.length;
    state.found = new Array(n).fill(false);
    state.foundAt = new Array(n).fill(0);
    state.mistakes = 0;
    state.hintsLeft = HINTS_PER_SCENE;
    state.hintId = null;
    state.hintUntil = 0;
    state.sceneScore = 0;
    if (!keepScore) state.score = 0;
    state.startedAt = now;
    state.elapsedBase = 0;
    state.penaltySeconds = 0;
    state.paused = false;
    state.won = false;
    state.wrong = null;
    state.message = 'Click either picture where the two differ.';
    return state;
  }

  function elapsedSeconds(state, now) {
    if (state.won) return state.elapsedBase + state.penaltySeconds;
    if (state.paused) return state.elapsedBase + state.penaltySeconds;
    return state.elapsedBase + (now - state.startedAt) / 1000 + state.penaltySeconds;
  }

  function formatTime(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function starRating(state, now) {
    const t = elapsedSeconds(state, now);
    const par = scene(state).diffs.length * 22;   // generous par per scene
    let stars = 1;
    if (state.mistakes <= 3 && t <= par * 1.6) stars = 2;
    if (state.mistakes <= 1 && t <= par) stars = 3;
    return stars;
  }

  /* ----------------------------------------------------------- actions */
  // Returns 'found' | 'wrong' | 'already' | 'button:<id>' | 'ignored'.
  function clickAt(state, x, y, now) {
    for (const b of buttons(state)) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        return pressButton(state, b.id, now);
      }
    }
    if (state.paused || state.won) return 'ignored';
    for (let panel = 0; panel < 2; panel++) {
      const lx = x - PANEL_X[panel];
      const ly = y - PANEL_Y;
      if (lx < 0 || lx > PW || ly < 0 || ly > PH) continue;
      // Nearest difference within its radius wins, so overlapping targets
      // still resolve to the one the player most likely meant.
      let best = -1;
      let bestDist = Infinity;
      scene(state).diffs.forEach((d, i) => {
        const dist = Math.hypot(lx - d.x, ly - d.y);
        if (dist <= d.r + 6 && dist < bestDist) { best = i; bestDist = dist; }
      });
      if (best >= 0 && state.found[best]) {
        state.message = 'Already found: ' + scene(state).diffs[best].label + '.';
        return 'already';
      }
      if (best >= 0) {
        state.found[best] = true;
        state.foundAt[best] = now;
        if (state.hintId === scene(state).diffs[best].id) state.hintId = null;
        const gain = FOUND_POINTS;
        state.sceneScore += gain;
        state.score += gain;
        const left = remaining(state);
        state.message = scene(state).diffs[best].label + '!  ' +
          (left === 0 ? 'That was the last one.' : left + (left === 1 ? ' difference' : ' differences') + ' to go.');
        if (left === 0) {
          state.won = true;
          state.wonAt = now;
          state.elapsedBase = elapsedSeconds(state, now) - state.penaltySeconds;
          const bonus = Math.max(0, 600 - Math.floor(elapsedSeconds(state, now)) * 2);
          state.sceneScore += bonus;
          state.score += bonus;
          state.completed[state.level] = true;
          state.stars[state.level] = Math.max(state.stars[state.level], starRating(state, now));
        }
        return 'found';
      }
      state.mistakes += 1;
      state.penaltySeconds += WRONG_TIME_PENALTY;
      state.sceneScore = Math.max(0, state.sceneScore - WRONG_SCORE_PENALTY);
      state.score = Math.max(0, state.score - WRONG_SCORE_PENALTY);
      state.wrong = { x: lx, y: ly, panel, until: now + 650 };
      state.shakeUntil = now + 320;
      state.message = 'Not there — +' + WRONG_TIME_PENALTY + 's and −' + WRONG_SCORE_PENALTY + ' points.';
      return 'wrong';
    }
    return 'ignored';
  }

  function useHint(state, now) {
    if (state.paused || state.won) return 'ignored';
    if (state.hintsLeft <= 0) {
      state.message = 'No hints left in this scene.';
      return 'no-hints';
    }
    const open = scene(state).diffs.filter((d, i) => !state.found[i]);
    if (!open.length) return 'ignored';
    // Deterministic pick (first unfound) keeps screenshots reproducible;
    // in play it still feels fair because scenes are scanned in any order.
    const pick = open[Math.floor(open.length / 2)];
    state.hintId = pick.id;
    state.hintUntil = now + 2600;
    state.hintsLeft -= 1;
    state.sceneScore = Math.max(0, state.sceneScore - 25);
    state.score = Math.max(0, state.score - 25);
    state.message = 'Hint: look where the ring pulses. (' + state.hintsLeft + ' left)';
    return 'hint';
  }

  function pressButton(state, id, now) {
    if (id === 'hint') return useHint(state, now) === 'hint' ? 'button:hint' : 'button:hint-denied';
    if (id === 'restart') { startLevel(state, state.level, now, true); return 'button:restart'; }
    if (id === 'next') {
      startLevel(state, (state.level + 1) % Scenes.SCENES.length, now, true);
      return 'button:next';
    }
    if (id === 'replay') { startLevel(state, state.level, now, true); return 'button:replay'; }
    if (id === 'pause') { togglePause(state, now); return 'button:pause'; }
    if (id === 'resume') { togglePause(state, now); return 'button:resume'; }
    if (id.startsWith('scene-')) {
      startLevel(state, Number(id.slice(6)), now, true);
      return 'button:' + id;
    }
    return 'ignored';
  }

  function togglePause(state, now) {
    if (state.won) return;
    if (state.paused) {
      state.startedAt = now;
      state.paused = false;
    } else {
      state.elapsedBase += (now - state.startedAt) / 1000;
      state.paused = true;
    }
  }

  function keyAction(state, key, now) {
    const k = String(key).toLowerCase();
    if (k === 'h') return pressButton(state, 'hint', now);
    if (k === 'r') return pressButton(state, 'restart', now);
    if (k === 'n') return pressButton(state, 'next', now);
    if (k === 'p' || k === 'escape') { togglePause(state, now); return 'button:pause'; }
    if (k === '1' || k === '2' || k === '3') return pressButton(state, 'scene-' + (Number(k) - 1), now);
    if (k === 'enter' && state.won) return pressButton(state, 'next', now);
    return 'ignored';
  }

  // Clickable chrome. Overlay buttons replace the HUD buttons while the
  // win / pause card is up, so a stray click cannot restart under the card.
  function buttons(state) {
    const list = [];
    for (let i = 0; i < Scenes.SCENES.length; i++) {
      list.push({ id: 'scene-' + i, x: 470 + i * 118, y: 18, w: 108, h: 42 });
    }
    if (state.won) {
      list.push({ id: 'next', x: W / 2 - 196, y: 468, w: 184, h: 54 });
      list.push({ id: 'replay', x: W / 2 + 12, y: 468, w: 184, h: 54 });
    } else if (state.paused) {
      list.push({ id: 'resume', x: W / 2 - 196, y: 408, w: 184, h: 54 });
      list.push({ id: 'restart', x: W / 2 + 12, y: 408, w: 184, h: 54 });
    } else {
      list.push({ id: 'hint', x: 786, y: 592, w: 138, h: 54 });
      list.push({ id: 'restart', x: 936, y: 592, w: 138, h: 54 });
      list.push({ id: 'next', x: 1086, y: 592, w: 138, h: 54 });
      list.push({ id: 'pause', x: 1196, y: 18, w: 50, h: 42 });
    }
    return list;
  }

  /* ---------------------------------------------------------- render */
  const INK = '#f7ead0';
  const INK_DIM = 'rgba(247,234,208,0.72)';
  const CORAL = '#fb7185';
  const TEAL = '#2ec4b6';
  const GOLD = '#ffd166';

  function text(ctx, str, x, y, font, fill, align) {
    ctx.font = font; ctx.fillStyle = fill;
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }
  function pill(ctx, x, y, w, h, fill, stroke) {
    rr(ctx, x, y, w, h, h / 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.8; ctx.stroke(); }
  }
  function drawButton(ctx, b, label, sub, state, primary) {
    const hovered = state.hover === b.id;
    ctx.save();
    ctx.shadowColor = 'rgba(8,6,28,0.45)';
    ctx.shadowBlur = hovered ? 16 : 9;
    ctx.shadowOffsetY = hovered ? 5 : 3;
    rr(ctx, b.x, b.y, b.w, b.h, 15);
    ctx.fillStyle = primary ? (hovered ? '#ff8fa3' : CORAL) : (hovered ? '#4a4480' : '#3a3568');
    ctx.fill();
    ctx.restore();
    rr(ctx, b.x, b.y, b.w, b.h, 15);
    ctx.strokeStyle = primary ? 'rgba(255,255,255,0.55)' : 'rgba(247,234,208,0.28)';
    ctx.lineWidth = 1.8; ctx.stroke();
    rr(ctx, b.x + 3, b.y + 3, b.w - 6, b.h / 2 - 3, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fill();
    text(ctx, label, b.x + b.w / 2, b.y + b.h / 2 - (sub ? 9 : 0),
      '700 19px ' + FONT, primary ? '#3a1430' : INK, 'center');
    if (sub) {
      text(ctx, sub, b.x + b.w / 2, b.y + b.h / 2 + 14,
        '600 11.5px ' + FONT, primary ? 'rgba(58,20,48,0.75)' : INK_DIM, 'center');
    }
  }
  function star(ctx, x, y, r, fill) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 ? r * 0.46 : r;
      const px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }

  function renderHeader(ctx, state, now) {
    // Logo: two overlapping picture frames, one coral, one teal.
    rr(ctx, 36, 20, 34, 40, 7); ctx.fillStyle = CORAL; ctx.fill();
    rr(ctx, 52, 14, 34, 40, 7); ctx.fillStyle = TEAL; ctx.fill();
    rr(ctx, 52, 14, 34, 40, 7); ctx.strokeStyle = 'rgba(20,16,48,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    circ(ctx, 63, 27, 5, '#fff6e8');
    poly(ctx, [[56, 50], [68, 38], [76, 46], [82, 40], [82, 50]], '#1f6f66');
    text(ctx, 'Twin Pictures', 100, 32, '700 33px ' + SERIF, INK);
    text(ctx, 'S P O T   T H E   D I F F E R E N C E', 102, 59, '700 11.5px ' + FONT, GOLD);
    // Scene selector pills.
    const names = ['1 · Harbor', '2 · Market', '3 · Bakery'];
    for (const b of buttons(state)) {
      if (!b.id.startsWith('scene-')) continue;
      const i = Number(b.id.slice(6));
      const active = i === state.level;
      pill(ctx, b.x, b.y, b.w, b.h, active ? GOLD : 'rgba(247,234,208,0.10)',
        active ? 'rgba(255,255,255,0.7)' : 'rgba(247,234,208,0.25)');
      text(ctx, names[i], b.x + b.w / 2, b.y + b.h / 2 - 1, '700 15.5px ' + FONT,
        active ? '#4a2c14' : INK, 'center');
      if (state.completed[i]) {
        circ(ctx, b.x + b.w - 2, b.y + 3, 9, TEAL);
        seg(ctx, b.x + b.w - 6, b.y + 3, b.x + b.w - 3.2, b.y + 6.4, '#123a36', 2.6);
        seg(ctx, b.x + b.w - 3.2, b.y + 6.4, b.x + b.w + 2.2, b.y - 1.6, '#123a36', 2.6);
      }
    }
    // Timer + score pills, pause button.
    pill(ctx, 836, 18, 128, 42, 'rgba(20,16,48,0.55)', 'rgba(247,234,208,0.25)');
    circ(ctx, 860, 39, 11, 'none');
    ctx.beginPath(); ctx.arc(860, 39, 11, 0, Math.PI * 2);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2.6; ctx.stroke();
    seg(ctx, 860, 39, 860, 31, GOLD, 2.6);
    seg(ctx, 860, 39, 866, 42, GOLD, 2.6);
    text(ctx, formatTime(elapsedSeconds(state, now)), 918, 40, '700 20px ' + FONT, INK, 'center');
    pill(ctx, 976, 18, 208, 42, 'rgba(20,16,48,0.55)', 'rgba(247,234,208,0.25)');
    star(ctx, 1000, 39, 11, GOLD);
    text(ctx, 'Score ' + state.score, 1088, 40, '700 19px ' + FONT, INK, 'center');
    if (!state.won && !state.paused) {
      pill(ctx, 1196, 18, 50, 42, state.hover === 'pause' ? '#4a4480' : 'rgba(247,234,208,0.10)',
        'rgba(247,234,208,0.25)');
      fillPauseGlyph(ctx, 1221, 39);
    }
  }
  function fillPauseGlyph(ctx, x, y) {
    ctx.fillStyle = INK;
    rr(ctx, x - 8, y - 10, 6, 20, 2.5); ctx.fill();
    rr(ctx, x + 2, y - 10, 6, 20, 2.5); ctx.fill();
  }

  function renderPanel(ctx, state, panel, now, shakeX) {
    const x = PANEL_X[panel] + shakeX;
    const y = PANEL_Y;
    ctx.save();
    ctx.shadowColor = 'rgba(6,4,24,0.6)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 12;
    rr(ctx, x - 10, y - 10, PW + 20, PH + 20, 20);
    ctx.fillStyle = '#f7ead0'; ctx.fill();
    ctx.restore();
    rr(ctx, x - 10, y - 10, PW + 20, PH + 20, 20);
    ctx.strokeStyle = 'rgba(120,85,45,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    ctx.save();
    rr(ctx, x, y, PW, PH, 12); ctx.clip();
    ctx.translate(x, y);
    const alt = panel === 1 ? () => true : () => false;
    scene(state).paint(ctx, alt);
    ctx.restore();
    // Found markers ring both pictures.
    scene(state).diffs.forEach((d, i) => {
      if (state.found[i]) drawFoundMarker(ctx, x + d.x, y + d.y, d, state.foundAt[i], now);
    });
    // Hint pulse on both pictures.
    if (state.hintId && now < state.hintUntil) {
      const d = scene(state).diffs.find((q) => q.id === state.hintId);
      if (d) drawHintPulse(ctx, x + d.x, y + d.y, d, now);
    }
    // Wrong-click flash on the clicked picture only.
    if (state.wrong && state.wrong.panel === panel && now < state.wrong.until) {
      drawWrongMark(ctx, x + state.wrong.x, y + state.wrong.y, state.wrong.until - now);
    }
    // Picture tag, drawn last so it stays readable over a marker.
    pill(ctx, x + 14, y + 14, 104, 30, 'rgba(24,20,54,0.78)', 'rgba(255,255,255,0.4)');
    circ(ctx, x + 32, y + 29, 8, panel === 0 ? CORAL : TEAL);
    text(ctx, panel === 0 ? 'A' : 'B', x + 32, y + 30, '700 12px ' + FONT, '#241f4e', 'center');
    text(ctx, panel === 0 ? 'ORIGINAL' : 'ALTERED', x + 46, y + 30, '700 12.5px ' + FONT, INK);
  }

  function drawFoundMarker(ctx, x, y, d, foundAt, now) {
    const age = Math.min(1, Math.max(0, (now - foundAt) / 320));
    const pop = 1 + Math.sin(age * Math.PI) * 0.22;
    const r = Math.max(25, d.r * 0.95) * pop;
    ctx.save();
    ctx.shadowColor = 'rgba(20,10,40,0.45)';
    ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 7.5; ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.strokeStyle = CORAL; ctx.lineWidth = 4.6; ctx.stroke();
    // Check badge at the ring's top-right.
    const bx = x + r * 0.72, by = y - r * 0.72;
    circ(ctx, bx, by, 13, '#ffffff');
    circ(ctx, bx, by, 11, TEAL);
    seg(ctx, bx - 5, by + 0.5, bx - 1.5, by + 4.5, '#ffffff', 3.4);
    seg(ctx, bx - 1.5, by + 4.5, bx + 5.5, by - 4.5, '#ffffff', 3.4);
    sparkle(ctx, x - r * 0.78, y - r * 0.55, 7, GOLD);
    sparkle(ctx, x + r * 0.55, y + r * 0.85, 5.5, '#ffffff');
  }

  function drawHintPulse(ctx, x, y, d, now) {
    const phase = (now % 900) / 900;
    for (let k = 0; k < 2; k++) {
      const p = (phase + k * 0.5) % 1;
      ctx.beginPath();
      ctx.arc(x, y, 16 + p * (d.r + 22), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,209,102,' + (0.95 * (1 - p)).toFixed(3) + ')';
      ctx.lineWidth = 4.5 - p * 2;
      ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(x, y, Math.max(24, d.r * 0.9), 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(74,44,20,0.85)'; ctx.lineWidth = 7;
    ctx.setLineDash([9, 7]); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, Math.max(24, d.r * 0.9), 0, Math.PI * 2);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 4.2;
    ctx.setLineDash([9, 7]); ctx.stroke(); ctx.setLineDash([]);
    sparkle(ctx, x, y - Math.max(24, d.r * 0.9) - 8, 8, GOLD);
  }

  function drawWrongMark(ctx, x, y, msLeft) {
    const a = Math.min(1, msLeft / 300);
    ctx.save();
    ctx.globalAlpha = a;
    circ(ctx, x, y, 21, 'rgba(60,10,20,0.45)');
    ctx.beginPath(); ctx.arc(x, y, 21, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff4d5e'; ctx.lineWidth = 4.4; ctx.stroke();
    seg(ctx, x - 9, y - 9, x + 9, y + 9, '#ff4d5e', 5);
    seg(ctx, x + 9, y - 9, x - 9, y + 9, '#ff4d5e', 5);
    ctx.restore();
  }

  function renderHud(ctx, state) {
    const total = scene(state).diffs.length;
    const left = remaining(state);
    ctx.save();
    ctx.shadowColor = 'rgba(6,4,24,0.5)';
    ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
    rr(ctx, 34, 566, 1212, 128, 20);
    ctx.fillStyle = 'rgba(38,33,78,0.92)'; ctx.fill();
    ctx.restore();
    rr(ctx, 34, 566, 1212, 128, 20);
    ctx.strokeStyle = 'rgba(247,234,208,0.20)'; ctx.lineWidth = 1.8; ctx.stroke();
    // Scene name + remaining counter, the number the player watches.
    text(ctx, scene(state).title, 64, 596, '700 23px ' + SERIF, INK);
    text(ctx, scene(state).place, 64, 622, '600 13px ' + FONT, INK_DIM);
    pill(ctx, 64, 640, 196, 40, left === 0 ? TEAL : CORAL, 'rgba(255,255,255,0.5)');
    text(ctx, left + ' of ' + total + ' left', 162, 661, '800 20px ' + FONT,
      left === 0 ? '#0f352f' : '#3a1430', 'center');
    // Progress dots.
    for (let i = 0; i < total; i++) {
      const dx = 446 + i * 29, dy = 606;
      if (state.found[i]) {
        circ(ctx, dx, dy, 11, TEAL);
        seg(ctx, dx - 4.5, dy + 0.5, dx - 1.2, dy + 4, '#0f352f', 2.8);
        seg(ctx, dx - 1.2, dy + 4, dx + 5, dy - 4, '#0f352f', 2.8);
      } else {
        ctx.beginPath(); ctx.arc(dx, dy, 10, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(247,234,208,0.45)'; ctx.lineWidth = 2.4; ctx.stroke();
        circ(ctx, dx, dy, 3, 'rgba(247,234,208,0.4)');
      }
    }
    text(ctx, foundCount(state) + ' found · ' + state.mistakes +
      (state.mistakes === 1 ? ' mistake' : ' mistakes'),
      435, 640, '600 14.5px ' + FONT, INK_DIM);
    text(ctx, state.message, 281, 668, '600 16.5px ' + FONT, GOLD);
    // Buttons.
    for (const b of buttons(state)) {
      if (b.id === 'hint') {
        drawButton(ctx, b, 'Hint × ' + state.hintsLeft, 'press H · −25 pts', state, state.hintsLeft > 0);
      } else if (b.id === 'restart' && !state.paused) {
        drawButton(ctx, b, 'Restart', 'press R', state, false);
      } else if (b.id === 'next' && !state.won) {
        drawButton(ctx, b, 'Next scene', 'press N', state, false);
      }
    }
  }

  function renderOverlayCard(ctx, state, now) {
    ctx.fillStyle = 'rgba(16,12,42,0.62)';
    ctx.fillRect(0, 0, W, H);
    const cardX = W / 2 - 260, cardY = state.won ? 168 : 196, cardW = 520, cardH = state.won ? 380 : 300;
    ctx.save();
    ctx.shadowColor = 'rgba(4,2,20,0.65)';
    ctx.shadowBlur = 34; ctx.shadowOffsetY = 16;
    rr(ctx, cardX, cardY, cardW, cardH, 26);
    ctx.fillStyle = '#fbf3df'; ctx.fill();
    ctx.restore();
    rr(ctx, cardX, cardY, cardW, cardH, 26);
    ctx.strokeStyle = 'rgba(160,115,70,0.6)'; ctx.lineWidth = 2.4; ctx.stroke();
    if (state.won) {
      // Deterministic confetti drifting down the card.
      const cols = [CORAL, TEAL, GOLD, '#7b5ea7', '#90be6d'];
      let seed = 987654;
      const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
      const fall = Math.min(1, (now - state.wonAt) / 1600);
      for (let i = 0; i < 46; i++) {
        const cx = cardX + 24 + rand() * (cardW - 48);
        const cy = cardY + 16 + ((rand() + fall * 0.55) % 1) * (cardH - 130);
        ctx.save();
        ctx.translate(cx, cy); ctx.rotate(rand() * Math.PI);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = cols[i % cols.length];
        ctx.fillRect(-5, -2.6, 10, 5.2);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      text(ctx, 'Scene complete!', W / 2, cardY + 52, '700 38px ' + SERIF, '#3a2c50', 'center');
      text(ctx, scene(state).title + ' — every difference found', W / 2, cardY + 88,
        '600 16px ' + FONT, '#8a6a4e', 'center');
      const stars = starRating(state, now);
      for (let i = 0; i < 3; i++) {
        const sx = W / 2 + (i - 1) * 84, sy = cardY + 148;
        star(ctx, sx, sy, 34, i < stars ? GOLD : '#e2d4ba');
        if (i < stars) star(ctx, sx, sy - 3, 26, '#ffe3a3');
      }
      const stats = [
        ['Time', formatTime(elapsedSeconds(state, now))],
        ['Mistakes', String(state.mistakes)],
        ['Scene score', String(state.sceneScore)],
      ];
      stats.forEach(([label, value], i) => {
        const sx = W / 2 + (i - 1) * 152;
        text(ctx, value, sx, cardY + 216, '800 27px ' + FONT, '#3a2c50', 'center');
        text(ctx, label.toUpperCase(), sx, cardY + 244, '700 11.5px ' + FONT, '#a8895e', 'center');
      });
      for (const b of buttons(state)) {
        if (b.id === 'next') drawButton(ctx, b, 'Next scene →', 'press Enter or N', state, true);
        if (b.id === 'replay') drawButton(ctx, b, 'Replay scene', 'press R', state, false);
      }
    } else {
      text(ctx, 'Paused', W / 2, cardY + 62, '700 38px ' + SERIF, '#3a2c50', 'center');
      text(ctx, 'The pictures are covered while the clock rests.', W / 2, cardY + 104,
        '600 16px ' + FONT, '#8a6a4e', 'center');
      text(ctx, remaining(state) + ' of ' + scene(state).diffs.length + ' differences still hiding',
        W / 2, cardY + 146, '700 18px ' + FONT, '#3a2c50', 'center');
      for (const b of buttons(state)) {
        if (b.id === 'resume') drawButton(ctx, b, 'Keep looking', 'press P or Esc', state, true);
        if (b.id === 'restart') drawButton(ctx, b, 'Restart scene', 'press R', state, false);
      }
    }
  }

  function renderFrame(ctx, state, now) {
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#252052');
    bg.addColorStop(0.55, '#2e2763');
    bg.addColorStop(1, '#1d1a42');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    // Faint starfield / confetti dots behind the chrome.
    let seed = 31415;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 90; i++) {
      ctx.globalAlpha = 0.10 + rand() * 0.3;
      circ(ctx, rand() * W, rand() * H, 0.8 + rand() * 1.7, '#fff6dd');
    }
    ctx.globalAlpha = 1;
    renderHeader(ctx, state, now);
    const shakeX = now < state.shakeUntil
      ? Math.sin((state.shakeUntil - now) / 26) * 5 : 0;
    renderPanel(ctx, state, 0, now, shakeX);
    renderPanel(ctx, state, 1, now, shakeX);
    // Centre badge between the pictures.
    ctx.save();
    ctx.shadowColor = 'rgba(6,4,24,0.55)';
    ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
    circ(ctx, W / 2, PANEL_Y + PH / 2, 31, GOLD);
    ctx.restore();
    ctx.beginPath(); ctx.arc(W / 2, PANEL_Y + PH / 2, 31, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff6e8'; ctx.lineWidth = 3.4; ctx.stroke();
    // Magnifying glass glyph.
    const mx = W / 2 - 3, my = PANEL_Y + PH / 2 - 4;
    ctx.beginPath(); ctx.arc(mx, my, 11, 0, Math.PI * 2);
    ctx.strokeStyle = '#4a2c14'; ctx.lineWidth = 4.4; ctx.stroke();
    seg(ctx, mx + 8, my + 8, mx + 17, my + 17, '#4a2c14', 5.4);
    sparkle(ctx, mx - 3, my - 3, 5, '#ffffff');
    renderHud(ctx, state);
    if (state.won || state.paused) renderOverlayCard(ctx, state, now);
  }

  /* ------------------------------------------------------- browser boot */
  function boot() {
    const canvas = document.getElementById('game');
    const ctx = canvas.getContext('2d');
    const state = createState(performance.now());
    // Deterministic poses for screenshots: ?shot=cover|market|bakery|win|hint
    // Pre-finds some differences and freezes the clock; normal play (no
    // query string) is completely unaffected.
    const shot = new URLSearchParams(location.search).get('shot');
    if (shot) poseForShot(state, shot, performance.now());
    const toGame = (ev) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: (ev.clientX - rect.left) * W / rect.width,
        y: (ev.clientY - rect.top) * H / rect.height,
      };
    };
    canvas.addEventListener('pointerdown', (ev) => {
      const p = toGame(ev);
      clickAt(state, p.x, p.y, performance.now());
    });
    canvas.addEventListener('pointermove', (ev) => {
      const p = toGame(ev);
      const hit = buttons(state).find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
      state.hover = hit ? hit.id : null;
      canvas.style.cursor = hit ? 'pointer' : 'crosshair';
    });
    window.addEventListener('keydown', (ev) => {
      if (['h', 'r', 'n', 'p', '1', '2', '3', 'Escape', 'Enter'].includes(ev.key)) {
        keyAction(state, ev.key, performance.now());
        ev.preventDefault();
      }
    });
    const frame = () => {
      renderFrame(ctx, state, shot ? state.shotNow : performance.now());
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    window.__twinPictures = { state, clickAt, keyAction, renderFrame };
  }

  // Pose a mid-game / win / hint state for a screenshot. `now` is frozen in
  // state.shotNow so the timer, marker pop and hint pulse hold still.
  function poseForShot(state, shot, now) {
    const poses = {
      cover: { level: 0, found: [0, 2, 4, 6], elapsed: 74, mistakes: 1, message: 'The lighthouse stripes changed!  4 differences to go.' },
      market: { level: 1, found: [1, 3, 5, 7], elapsed: 96, mistakes: 2, message: 'The sign shows a coffee cup!  5 differences to go.' },
      hint: { level: 2, found: [0, 3, 6], elapsed: 121, mistakes: 1, hint: true, message: 'Hint: look where the ring pulses. (2 left)' },
      win: { level: 1, found: 'all', elapsed: 118, mistakes: 1, message: 'That was the last one.' },
    };
    const pose = poses[shot] || poses.cover;
    startLevel(state, pose.level, now, false);
    const diffs = scene(state).diffs;
    const idx = pose.found === 'all' ? diffs.map((_, i) => i) : pose.found;
    for (const i of idx) {
      state.found[i] = true;
      state.foundAt[i] = now - 900;               // markers fully popped in
      state.sceneScore += FOUND_POINTS;
      state.score += FOUND_POINTS;
    }
    state.mistakes = pose.mistakes;
    state.penaltySeconds = pose.mistakes * WRONG_TIME_PENALTY;
    state.elapsedBase = pose.elapsed - state.penaltySeconds;
    state.startedAt = now;
    state.message = pose.message;
    if (pose.hint) {
      const open = diffs.filter((d, i) => !state.found[i]);
      state.hintId = open[Math.floor(open.length / 2)].id;
      state.hintUntil = now + 2600;
      state.hintsLeft = HINTS_PER_SCENE - 1;
    }
    if (pose.found === 'all') {
      state.won = true;
      state.wonAt = now - 900;
      state.completed[state.level] = true;
      state.stars[state.level] = starRating(state, now);
    }
    state.shotNow = now;
    return state;
  }

  return {
    W, H, PANEL_X, PANEL_Y, PW, PH,
    createState, startLevel, clickAt, keyAction, useHint, pressButton,
    buttons, remaining, foundCount, elapsedSeconds, formatTime,
    starRating, renderFrame, poseForShot, scene,
    boot: typeof document !== 'undefined' ? boot : null,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TwinGame;
if (typeof document !== 'undefined' && document.getElementById('game')) TwinGame.boot();
