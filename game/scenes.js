'use strict';
/*
 * Twin Pictures — procedural scene painters.
 *
 * Every picture in the game is drawn from scratch with canvas paths: no
 * image assets, no fonts to download, no network. Each painter receives an
 * `alt` lookup: alt('sail') is false for the left-hand picture and true for
 * the right-hand one, and the painter branches on it exactly where a
 * difference lives. The SCENES table at the bottom lists, per scene, the
 * click target (x, y, radius in picture coordinates) for every difference,
 * so gameplay, hints and markers all read from the same source of truth.
 *
 * Picture coordinate space: 560 x 452 for every scene.
 */
const TwinScenes = (() => {
  const PW = 560;
  const PH = 452;

  /* ---------------------------------------------------------- helpers */
  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
  function circ(ctx, x, y, r, fill) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function ell(ctx, x, y, rx, ry, fill, rot) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function poly(ctx, pts, fill) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  }
  function seg(ctx, x1, y1, x2, y2, stroke, width, cap) {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    ctx.strokeStyle = stroke; ctx.lineWidth = width;
    ctx.lineCap = cap || 'round'; ctx.stroke();
  }
  function gradV(ctx, y0, y1, stops) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    for (const [at, col] of stops) g.addColorStop(at, col);
    return g;
  }
  function fillRect(ctx, x, y, w, h, fill) { ctx.fillStyle = fill; ctx.fillRect(x, y, w, h); }
  // Deterministic pseudo-random stream: both pictures get identical
  // stars / sparkles / cobbles because the seed never depends on `alt`.
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function sparkle(ctx, x, y, r, fill) {
    poly(ctx, [[x, y - r], [x + r * 0.28, y - r * 0.28], [x + r, y], [x + r * 0.28, y + r * 0.28],
               [x, y + r], [x - r * 0.28, y + r * 0.28], [x - r, y], [x - r * 0.28, y - r * 0.28]], fill);
  }
  function cloud(ctx, x, y, s, fill) {
    ctx.fillStyle = fill;
    ell(ctx, x, y, 34 * s, 13 * s, fill);
    ell(ctx, x - 24 * s, y + 4 * s, 22 * s, 10 * s, fill);
    ell(ctx, x + 26 * s, y + 4 * s, 24 * s, 11 * s, fill);
    ell(ctx, x + 2 * s, y - 8 * s, 20 * s, 12 * s, fill);
  }
  function gull(ctx, x, y, s, stroke) {
    ctx.beginPath();
    ctx.arc(x - 9 * s, y, 9 * s, Math.PI * 1.15, Math.PI * 1.95);
    ctx.arc(x + 9 * s, y, 9 * s, Math.PI * 1.05, Math.PI * 1.85);
    ctx.strokeStyle = stroke; ctx.lineWidth = 2.4 * s; ctx.lineCap = 'round'; ctx.stroke();
  }
  function glow(ctx, x, y, r, inner) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, inner);
    g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  // A sitting cat in profile-ish front view; `body`/`patch` recolor it.
  function sittingCat(ctx, x, y, s, body, patch, scarf) {
    ell(ctx, x, y + 16 * s, 17 * s, 6 * s, 'rgba(20,16,40,0.28)');      // ground shadow
    ell(ctx, x, y, 15 * s, 18 * s, body);                                // haunches
    ell(ctx, x - 11 * s, y + 12 * s, 8 * s, 6 * s, body);                // paws
    ell(ctx, x + 11 * s, y + 12 * s, 8 * s, 6 * s, body);
    ctx.beginPath();                                                     // tail curling round
    ctx.arc(x + 13 * s, y + 8 * s, 11 * s, -0.4, 2.2);
    ctx.strokeStyle = body; ctx.lineWidth = 6 * s; ctx.lineCap = 'round'; ctx.stroke();
    circ(ctx, x, y - 24 * s, 12.5 * s, body);                            // head
    poly(ctx, [[x - 11 * s, y - 31 * s], [x - 12 * s, y - 43 * s], [x - 2 * s, y - 35 * s]], body);
    poly(ctx, [[x + 11 * s, y - 31 * s], [x + 12 * s, y - 43 * s], [x + 2 * s, y - 35 * s]], body);
    poly(ctx, [[x - 9 * s, y - 33 * s], [x - 9.5 * s, y - 39 * s], [x - 4 * s, y - 34 * s]], '#f2a7a7');
    poly(ctx, [[x + 9 * s, y - 33 * s], [x + 9.5 * s, y - 39 * s], [x + 4 * s, y - 34 * s]], '#f2a7a7');
    if (patch) ell(ctx, x - 6 * s, y - 6 * s, 7 * s, 10 * s, patch);     // chest patch
    circ(ctx, x - 4.5 * s, y - 25 * s, 1.7 * s, '#26222e');              // eyes
    circ(ctx, x + 4.5 * s, y - 25 * s, 1.7 * s, '#26222e');
    poly(ctx, [[x - 2 * s, y - 20 * s], [x + 2 * s, y - 20 * s], [x, y - 17.5 * s]], '#d96a6a');
    if (scarf) {
      rr(ctx, x - 11 * s, y - 15 * s, 22 * s, 6 * s, 3 * s);
      ctx.fillStyle = scarf; ctx.fill();
      poly(ctx, [[x + 6 * s, y - 10 * s], [x + 12 * s, y - 10 * s], [x + 10 * s, y + 2 * s], [x + 5 * s, y + 1 * s]], scarf);
    }
  }

  /* ============================================================ SCENE 1
   * Lantern Harbor at Dusk — 8 differences.
   */
  function paintHarbor(ctx, alt) {
    // Sky
    fillRect(ctx, 0, 0, PW, 276, gradV(ctx, 0, 276, [
      [0, '#232553'], [0.38, '#4b3a75'], [0.68, '#9a5578'], [0.9, '#e07f5f'], [1, '#f4a261'],
    ]));
    const stars = rng(7101);
    for (let i = 0; i < 70; i++) {
      const x = stars() * PW, y = stars() * 150, r = 0.7 + stars() * 1.5;
      ctx.globalAlpha = 0.35 + stars() * 0.6 * (1 - y / 170);
      circ(ctx, x, y, r, '#fff6dd');
    }
    ctx.globalAlpha = 1;
    // Moon: crescent on the left picture, full disc on the right.
    glow(ctx, 72, 62, 52, 'rgba(255,240,200,0.35)');
    circ(ctx, 72, 62, 21, '#f7ead0');
    circ(ctx, 65, 56, 4, '#e8d5ae'); circ(ctx, 79, 70, 3, '#e8d5ae'); circ(ctx, 76, 52, 2.4, '#e8d5ae');
    if (!alt('moon')) circ(ctx, 84, 55, 18, '#2c2a5e');
    cloud(ctx, 168, 66, 1.0, 'rgba(88,62,110,0.85)');
    cloud(ctx, 330, 44, 0.8, 'rgba(104,72,118,0.8)');
    cloud(ctx, 468, 92, 0.9, 'rgba(150,84,104,0.75)');
    cloud(ctx, 250, 118, 0.65, 'rgba(190,105,105,0.55)');
    // Gulls — one is missing on the right.
    gull(ctx, 150, 108, 1.0, '#2e2a4e');
    if (!alt('gull')) gull(ctx, 238, 84, 0.85, '#2e2a4e');
    gull(ctx, 318, 126, 0.7, '#3a3260');
    gull(ctx, 430, 58, 0.8, '#2e2a4e');
    // Setting sun + halo, low over the water.
    glow(ctx, 404, 252, 120, 'rgba(255,170,90,0.55)');
    circ(ctx, 404, 252, 33, '#ffd9a0');
    circ(ctx, 404, 252, 27, '#ffe9bf');
    // Distant headlands.
    poly(ctx, [[0, 276], [0, 238], [70, 222], [150, 240], [215, 262], [250, 276]], '#3d3468');
    poly(ctx, [[330, 276], [392, 250], [452, 246], [560, 262], [560, 276]], '#463a70');
    poly(ctx, [[0, 276], [0, 254], [90, 244], [180, 264], [230, 276]], '#2f2a56');
    // Shore houses, left.
    const house = (x, y, w, h, wall, roof, litWindows) => {
      fillRect(ctx, x, y, w, h, wall);
      fillRect(ctx, x + w - 7, y, 7, h, 'rgba(30,20,60,0.18)');
      poly(ctx, [[x - 6, y + 2], [x + w / 2, y - h * 0.52], [x + w + 6, y + 2]], roof);
      fillRect(ctx, x + w - 16, y - h * 0.52, 8, 16, '#5a4a72');
      for (let i = 0; i < litWindows.length; i++) {
        const wx = x + 9 + i * (w - 24) / Math.max(1, litWindows.length - 1 || 1);
        const wy = y + h * 0.34;
        rr(ctx, wx, wy, 13, 17, 2);
        ctx.fillStyle = litWindows[i] ? '#ffd98a' : '#3c3866'; ctx.fill();
        ctx.strokeStyle = 'rgba(40,30,70,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
        seg(ctx, wx + 6.5, wy, wx + 6.5, wy + 17, 'rgba(40,30,70,0.55)', 1.4);
        if (litWindows[i]) glow(ctx, wx + 6, wy + 8, 20, 'rgba(255,200,110,0.35)');
      }
      rr(ctx, x + w / 2 - 8, y + h - 26, 16, 26, 3);
      ctx.fillStyle = '#4a3a5e'; ctx.fill();
      circ(ctx, x + w / 2 + 4, y + h - 13, 1.8, '#ffd98a');
    };
    house(18, 216, 62, 62, '#e8b4a0', '#7a4460', [true, true]);
    // Difference: the middle house's right window goes dark.
    house(88, 204, 72, 74, '#f2d5a7', '#8a4a52', [true, !alt('window')]);
    house(168, 224, 54, 54, '#c9a8c8', '#5e4470', [true]);
    // Lighthouse on its rock, right.
    poly(ctx, [[466, 282], [486, 252], [528, 250], [548, 282]], '#38305e');
    poly(ctx, [[486, 252], [528, 250], [540, 282], [500, 282]], '#443a6c');
    const stripe = alt('lighthouse') ? '#2a9d8f' : '#e4572e';
    poly(ctx, [[494, 252], [499, 168], [521, 168], [526, 252]], '#f4ead8');
    poly(ctx, [[496.5, 228], [498, 206], [522, 206], [523.5, 228]], stripe);
    poly(ctx, [[498.6, 190], [499.6, 172], [520.4, 172], [521.4, 190]], stripe);
    fillRect(ctx, 492, 160, 36, 9, '#38305e');
    rr(ctx, 500, 138, 20, 23, 3); ctx.fillStyle = '#ffd98a'; ctx.fill();
    ctx.strokeStyle = '#38305e'; ctx.lineWidth = 2.4; ctx.stroke();
    seg(ctx, 510, 138, 510, 161, '#38305e', 2);
    poly(ctx, [[496, 138], [510, 122], [524, 138]], '#e4572e');
    circ(ctx, 510, 119, 3.4, '#38305e');
    glow(ctx, 510, 149, 46, 'rgba(255,214,130,0.6)');
    // Light beam sweeping left over the water.
    ctx.beginPath();
    ctx.moveTo(502, 146); ctx.lineTo(300, 196); ctx.lineTo(308, 224); ctx.lineTo(502, 158);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,222,150,0.13)'; ctx.fill();
    rr(ctx, 503, 232, 14, 20, 4); ctx.fillStyle = '#4a3a5e'; ctx.fill();
    // Festoon of paper lanterns from the houses toward the lighthouse.
    const lanternCols = ['#ffb703', '#fb7185', '#2ec4b6', '#ffd166', '#f4845f', '#90e0c0', '#ffb703', '#fb7185'];
    const wire = (x0, y0, x1, y1, sag, n, offset) => {
      ctx.beginPath(); ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + sag, x1, y1);
      ctx.strokeStyle = 'rgba(30,24,56,0.85)'; ctx.lineWidth = 1.8; ctx.stroke();
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * (x0 + x1) / 2 + t * t * x1;
        const y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (Math.max(y0, y1) + sag) + t * t * y1;
        // Difference: one lantern in the first string is unlit grey-blue.
        const unlit = alt('lantern') && offset === 0 && i === 3;
        seg(ctx, x, y, x, y + 5, 'rgba(30,24,56,0.85)', 1.6);
        if (!unlit) glow(ctx, x, y + 13, 17, 'rgba(255,200,110,0.4)');
        ell(ctx, x, y + 13, 7.5, 9, unlit ? '#5a6486' : lanternCols[(i + offset) % lanternCols.length]);
        ell(ctx, x, y + 13, 7.5, 3.2, 'rgba(255,255,255,0.28)');
        seg(ctx, x - 7.5, y + 13, x + 7.5, y + 13, 'rgba(60,30,40,0.35)', 1.2);
      }
    };
    seg(ctx, 30, 196, 30, 140, '#4a3a5e', 5);
    seg(ctx, 292, 268, 292, 128, '#4a3a5e', 5);
    wire(30, 142, 292, 130, 34, 7, 0);
    wire(292, 130, 494, 156, 30, 6, 3);
    // Water.
    fillRect(ctx, 0, 276, PW, PH - 276, gradV(ctx, 276, PH, [
      [0, '#7a5a7e'], [0.18, '#4a4a7e'], [0.55, '#2e3a6e'], [1, '#1f2a52'],
    ]));
    // Sun glitter path.
    const glitter = rng(4242);
    for (let i = 0; i < 90; i++) {
      const t = glitter();
      const y = 280 + t * 150;
      const spread = 14 + t * 66;
      const x = 404 + (glitter() - 0.5) * 2 * spread;
      const w = 5 + glitter() * 16 * (0.4 + t);
      ctx.globalAlpha = 0.25 + glitter() * 0.55;
      rr(ctx, x - w / 2, y, w, 2.6, 1.3);
      ctx.fillStyle = glitter() > 0.4 ? '#ffc98a' : '#ff9e7a'; ctx.fill();
    }
    ctx.globalAlpha = 1;
    // General wave sparkle + house/lighthouse reflections.
    const waves = rng(90210);
    for (let i = 0; i < 110; i++) {
      const x = waves() * PW, y = 284 + waves() * 158, w = 6 + waves() * 20;
      ctx.globalAlpha = 0.1 + waves() * 0.3;
      rr(ctx, x, y, w, 2.2, 1.1);
      ctx.fillStyle = waves() > 0.5 ? '#a8c8e8' : '#7a9cc8'; ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 16; i++) {
      const y = 284 + i * 7;
      ctx.globalAlpha = 0.32 - i * 0.016;
      rr(ctx, 502 + Math.sin(i * 1.7) * 5, y, 18 - i * 0.5, 3, 1.5);
      ctx.fillStyle = '#ffd98a'; ctx.fill();
      rr(ctx, 96 + Math.cos(i * 1.3) * 6, y, 44 - i * 1.6, 3, 1.5);
      ctx.fillStyle = '#f4a261'; ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Sailboat, centre-left. Difference: sail cream vs coral.
    ell(ctx, 252, 348, 62, 8, 'rgba(16,18,44,0.35)');
    seg(ctx, 252, 228, 252, 332, '#5a4030', 5);
    poly(ctx, [[258, 236], [258, 322], [306, 322]], alt('sail') ? '#f4845f' : '#f7ead0');
    poly(ctx, [[258, 236], [258, 322], [306, 322]], 'rgba(120,70,90,0.10)');
    poly(ctx, [[246, 248], [246, 322], [212, 322]], '#e8dcc4');
    poly(ctx, [[246, 248], [246, 322], [212, 322]], 'rgba(120,70,90,0.14)');
    seg(ctx, 252, 228, 306, 322, 'rgba(40,30,60,0.6)', 1.6);
    seg(ctx, 252, 228, 212, 322, 'rgba(40,30,60,0.6)', 1.6);
    poly(ctx, [[252, 228], [272, 234], [252, 242]], '#2ec4b6');           // pennant
    poly(ctx, [[196, 326], [312, 326], [292, 350], [218, 350]], '#8a4a52');
    poly(ctx, [[196, 326], [312, 326], [306, 334], [204, 334]], '#a85a5e');
    fillRect(ctx, 196, 323, 116, 5, '#f2d5a7');
    circ(ctx, 238, 340, 4.5, '#ffd98a'); circ(ctx, 262, 340, 4.5, '#ffd98a'); circ(ctx, 286, 340, 4.5, '#ffd98a');
    // Rowboat with a fisher, right. Difference: stern lantern missing.
    ell(ctx, 436, 392, 58, 7, 'rgba(16,18,44,0.35)');
    poly(ctx, [[386, 372], [488, 372], [468, 394], [404, 394]], '#2a7f76');
    poly(ctx, [[386, 372], [488, 372], [482, 380], [392, 380]], '#35a08f');
    fillRect(ctx, 384, 368, 106, 6, '#c98a5a');
    seg(ctx, 420, 376, 388, 404, '#8a5a3a', 4.5);                          // oar
    ell(ctx, 386, 406, 10, 4, '#a8703f', 0.6);
    circ(ctx, 442, 338, 10, '#e8b08a');                                    // fisher head
    poly(ctx, [[426, 334], [458, 334], [448, 322], [436, 322]], '#f4a261'); // hat
    poly(ctx, [[430, 372], [434, 348], [452, 348], [456, 372]], '#e4572e'); // jumper
    seg(ctx, 436, 354, 418, 372, '#e4572e', 7);
    seg(ctx, 452, 354, 466, 366, '#e4572e', 7);
    seg(ctx, 466, 366, 502, 330, '#5a4030', 3);                            // fishing rod
    seg(ctx, 502, 330, 502, 366, 'rgba(240,240,255,0.75)', 1.2);
    circ(ctx, 502, 368, 3, '#fb7185');
    if (!alt('boat-lantern')) {
      seg(ctx, 394, 372, 394, 338, '#5a4030', 4);
      glow(ctx, 394, 330, 30, 'rgba(255,200,110,0.65)');
      rr(ctx, 386, 320, 16, 20, 4); ctx.fillStyle = '#ffd166'; ctx.fill();
      ctx.strokeStyle = '#5a4030'; ctx.lineWidth = 2.2; ctx.stroke();
      seg(ctx, 394, 320, 394, 340, '#5a4030', 1.8);
      poly(ctx, [[384, 320], [404, 320], [394, 311]], '#5a4030');
    }
    // Buoy.
    ell(ctx, 344, 414, 20, 5, 'rgba(16,18,44,0.3)');
    poly(ctx, [[330, 412], [358, 412], [350, 392], [338, 392]], '#e4572e');
    fillRect(ctx, 335, 400, 18, 6, '#f7ead0');
    circ(ctx, 344, 388, 5, '#ffd166');
    // Foreground dock, bottom-left, with crates, barrel and the cat.
    poly(ctx, [[0, 452], [0, 410], [196, 392], [238, 452]], '#6e4a34');
    for (let i = 0; i < 6; i++) {
      const y = 404 + i * 9;
      seg(ctx, 0, y + 8, 210 + i * 6, y - 12, 'rgba(40,24,16,0.45)', 2.4);
    }
    for (let i = 0; i < 5; i++) seg(ctx, 26 + i * 44, 408 - i * 3, 34 + i * 46, 452, 'rgba(40,24,16,0.35)', 2);
    fillRect(ctx, 176, 380, 10, 44, '#54382a');
    fillRect(ctx, 20, 398, 10, 40, '#54382a');
    ell(ctx, 181, 380, 8, 4, '#7a5a40');
    // Coiled rope + crates + barrel.
    ctx.beginPath(); ctx.arc(160, 424, 15, 0, Math.PI * 2);
    ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 5; ctx.stroke();
    ctx.beginPath(); ctx.arc(160, 424, 8, 0, Math.PI * 2); ctx.stroke();
    const crate = (x, y, s) => {
      fillRect(ctx, x, y, s, s, '#a8703f');
      ctx.strokeStyle = '#7a4e28'; ctx.lineWidth = 3; ctx.strokeRect(x + 2, y + 2, s - 4, s - 4);
      seg(ctx, x + 2, y + 2, x + s - 2, y + s - 2, '#7a4e28', 2.4);
      seg(ctx, x + s - 2, y + 2, x + 2, y + s - 2, '#7a4e28', 2.4);
    };
    crate(34, 368, 40); crate(44, 336, 32);
    circ(ctx, 52, 332, 8, '#f4845f'); circ(ctx, 66, 330, 8, '#ffb703'); circ(ctx, 59, 322, 8, '#fb7185');
    poly(ctx, [[86, 412], [90, 376], [114, 376], [118, 412]], '#8a5a3a');
    ell(ctx, 102, 376, 12, 4.5, '#a8703f');
    seg(ctx, 88, 388, 116, 388, '#5a4030', 3.4); seg(ctx, 87, 402, 117, 402, '#5a4030', 3.4);
    // Difference: the dock cat is ginger on the left, grey on the right.
    sittingCat(ctx, 140, 402, 0.92, alt('cat') ? '#8d99ae' : '#e8913a', '#f7ead0', '#2ec4b6');
    // Reeds + rocks, bottom-right foreground.
    poly(ctx, [[470, 452], [500, 420], [540, 428], [560, 452]], '#2c2a52');
    poly(ctx, [[500, 420], [540, 428], [530, 452], [492, 452]], '#38305e');
    const reeds = rng(5150);
    for (let i = 0; i < 16; i++) {
      const x = 452 + reeds() * 104, h = 34 + reeds() * 44, lean = (reeds() - 0.5) * 16;
      ctx.beginPath(); ctx.moveTo(x, 452);
      ctx.quadraticCurveTo(x + lean * 0.4, 452 - h * 0.6, x + lean, 452 - h);
      ctx.strokeStyle = i % 3 ? '#2a7f76' : '#35a08f'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
      if (i % 4 === 0) ell(ctx, x + lean, 450 - h, 3.4, 8, '#8a5a3a');
    }
    // Soft vignette to seat the picture.
    const vg = ctx.createRadialGradient(280, 226, 240, 280, 226, 430);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(18,14,44,0.28)');
    fillRect(ctx, 0, 0, PW, PH, vg);
  }

  /* ============================================================ SCENE 2
   * Morning Market Street — 9 differences.
   */
  function paintMarket(ctx, alt) {
    fillRect(ctx, 0, 0, PW, 340, gradV(ctx, 0, 340, [
      [0, '#8ecae6'], [0.45, '#bfe3ee'], [0.8, '#fdeec9'], [1, '#fdeec9'],
    ]));
    glow(ctx, 492, 56, 86, 'rgba(255,214,120,0.75)');
    circ(ctx, 492, 56, 27, '#ffd166');
    circ(ctx, 492, 56, 21, '#ffe3a3');
    cloud(ctx, 92, 52, 0.95, 'rgba(255,255,255,0.92)');
    cloud(ctx, 268, 36, 0.7, 'rgba(255,255,255,0.85)');
    cloud(ctx, 392, 78, 0.6, 'rgba(255,248,230,0.8)');
    gull(ctx, 180, 66, 0.8, '#5a7a96');
    gull(ctx, 330, 52, 0.65, '#5a7a96');
    // Townhouse facades behind the stalls.
    const facade = (x, w, top, wall, roof, shutterCol, flowerBox) => {
      fillRect(ctx, x, top, w, 336 - top, wall);
      fillRect(ctx, x + w - 9, top, 9, 336 - top, 'rgba(90,60,40,0.14)');
      poly(ctx, [[x - 5, top + 3], [x + w / 2, top - 34], [x + w + 5, top + 3]], roof);
      fillRect(ctx, x + w - 26, top - 30, 13, 24, '#b08968');
      fillRect(ctx, x + w - 28, top - 34, 17, 6, '#8a6a4e');
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 2; col++) {
          const wx = x + 16 + col * (w - 58), wy = top + 26 + row * 74;
          fillRect(ctx, wx - 13, wy, 11, 42, shutterCol);
          fillRect(ctx, wx + 28, wy, 11, 42, shutterCol);
          seg(ctx, wx - 11, wy + 10, wx - 4, wy + 10, 'rgba(0,0,0,0.18)', 2);
          seg(ctx, wx - 11, wy + 22, wx - 4, wy + 22, 'rgba(0,0,0,0.18)', 2);
          seg(ctx, wx + 30, wy + 10, wx + 37, wy + 10, 'rgba(0,0,0,0.18)', 2);
          seg(ctx, wx + 30, wy + 22, wx + 37, wy + 22, 'rgba(0,0,0,0.18)', 2);
          rr(ctx, wx, wy, 26, 42, 9);
          ctx.fillStyle = '#dff2f7'; ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.4; ctx.stroke();
          seg(ctx, wx + 13, wy + 2, wx + 13, wy + 40, '#ffffff', 2.6);
          seg(ctx, wx + 2, wy + 21, wx + 24, wy + 21, '#ffffff', 2.6);
          poly(ctx, [[wx + 4, wy + 36], [wx + 14, wy + 6], [wx + 20, wy + 6], [wx + 10, wy + 36]], 'rgba(255,255,255,0.5)');
          if (flowerBox && row === 0) {
            rr(ctx, wx - 4, wy + 42, 34, 10, 3); ctx.fillStyle = '#8a5a3a'; ctx.fill();
            const cols = ['#fb7185', '#ffb703', '#f4845f', '#e4572e', '#ffd166'];
            for (let i = 0; i < 5; i++) {
              circ(ctx, wx + 1 + i * 7, wy + 41, 4.4, cols[i]);
              circ(ctx, wx + 4 + i * 7, wy + 45, 3.6, '#5a9e6f');
            }
          }
        }
      }
    };
    facade(-6, 128, 96, '#f6c6a5', '#b5524a', '#5a9e6f', true);
    // Difference: this house's shutters turn from green to plum.
    facade(122, 124, 78, '#f9e2ae', '#a85a5e', alt('shutters') ? '#7b5ea7' : '#2a9d8f', true);
    facade(246, 128, 92, '#cfe3c0', '#8a6a4e', '#e07a5f', false);
    facade(374, 132, 74, '#f4d8d8', '#9a5578', '#4a7fb5', true);
    facade(506, 70, 100, '#f2d5a7', '#b5524a', '#5a9e6f', false);
    // Bunting strung across the street. Difference: one flag changes colour.
    const bunting = (x0, y0, x1, y1, sag, n, offset, flipAt) => {
      ctx.beginPath(); ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2, Math.max(y0, y1) + sag, x1, y1);
      ctx.strokeStyle = 'rgba(90,64,48,0.8)'; ctx.lineWidth = 1.8; ctx.stroke();
      const cols = ['#e4572e', '#ffb703', '#2ec4b6', '#fb7185', '#7b5ea7', '#90be6d'];
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 0.82) / n;
        const pt = (t) => [
          (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * (x0 + x1) / 2 + t * t * x1,
          (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (Math.max(y0, y1) + sag) + t * t * y1,
        ];
        const [ax, ay] = pt(t0), [bx, by] = pt(t1);
        const col = (alt('bunting') && i === flipAt) ? '#3a86ff' : cols[(i + offset) % cols.length];
        poly(ctx, [[ax, ay], [bx, by], [(ax + bx) / 2, Math.max(ay, by) + 21]], col);
      }
    };
    bunting(8, 128, 280, 112, 40, 9, 0, 4);
    bunting(280, 112, 552, 132, 40, 9, 3, -1);
    // Lamp post, centre.
    seg(ctx, 280, 384, 280, 196, '#3d5a5e', 6);
    poly(ctx, [[266, 384], [294, 384], [288, 362], [272, 362]], '#3d5a5e');
    circ(ctx, 280, 250, 5, '#3d5a5e');
    seg(ctx, 280, 196, 280, 184, '#3d5a5e', 4);
    glow(ctx, 280, 172, 34, 'rgba(255,220,150,0.5)');
    rr(ctx, 268, 158, 24, 28, 7); ctx.fillStyle = '#fff3d6'; ctx.fill();
    ctx.strokeStyle = '#3d5a5e'; ctx.lineWidth = 3; ctx.stroke();
    poly(ctx, [[264, 158], [296, 158], [280, 144]], '#3d5a5e');
    circ(ctx, 280, 141, 3.6, '#3d5a5e');
    // A market stall: striped scalloped awning, posts, wooden counter.
    const stall = (x, w, stripeA) => {
      // Canvas back cloth so the goods and vendor read against the houses.
      fillRect(ctx, x + 4, 244, w - 8, 92, '#fdf0d5');
      for (let i = 0; i < 7; i++) {
        fillRect(ctx, x + 4 + i * (w - 8) / 7, 244, (w - 8) / 14, 92, 'rgba(224,170,114,0.35)');
      }
      fillRect(ctx, x + 4, 244, w - 8, 10, 'rgba(160,115,70,0.30)');
      seg(ctx, x + 8, 372, x + 8, 238, '#7a4e28', 6);
      seg(ctx, x + w - 8, 372, x + w - 8, 238, '#7a4e28', 6);
      ell(ctx, x + w / 2, 380, w / 2 + 8, 9, 'rgba(90,60,40,0.22)');
      for (let i = 0; i < 8; i++) {
        const sx = x - 6 + i * (w + 12) / 8;
        poly(ctx, [[sx, 244], [sx + 16, 206], [sx + (w + 12) / 8 + 16, 206], [sx + (w + 12) / 8, 244]],
          i % 2 ? '#fff6e8' : stripeA);
        circ(ctx, sx + (w + 12) / 16, 246, (w + 12) / 16, i % 2 ? '#fff6e8' : stripeA);
      }
      fillRect(ctx, x - 4, 200, w + 8, 8, 'rgba(90,60,40,0.25)');
      fillRect(ctx, x, 330, w, 44, '#a8703f');
      for (let i = 0; i < 6; i++) seg(ctx, x + 6 + i * (w - 12) / 5, 332, x + 6 + i * (w - 12) / 5, 372, 'rgba(90,55,25,0.5)', 2.4);
      fillRect(ctx, x - 4, 322, w + 8, 11, '#c98a5a');
      fillRect(ctx, x - 4, 322, w + 8, 4, '#e0aa72');
    };
    const crateOf = (x, y, fruit, leaf) => {
      for (let i = 0; i < 4; i++) circ(ctx, x + 9 + i * 15, y, 8.5, fruit);
      for (let i = 0; i < 3; i++) circ(ctx, x + 16 + i * 15, y - 11, 8.5, fruit);
      if (leaf) for (let i = 0; i < 3; i++) ell(ctx, x + 19 + i * 15, y - 19, 5, 3, '#5a9e6f', -0.5);
      poly(ctx, [[x - 2, y + 6], [x + 62, y + 6], [x + 57, y + 26], [x + 3, y + 26]], '#8a5a3a');
      seg(ctx, x + 1, y + 15, x + 59, y + 15, 'rgba(70,42,20,0.55)', 2.4);
    };
    // Left stall — fruit. Difference: awning stripes red vs teal.
    stall(26, 196, alt('awning') ? '#2a9d8f' : '#e4572e');
    // Vendor behind the counter. Difference: hat colour.
    poly(ctx, [[128, 330], [132, 296], [162, 296], [166, 330]], '#4a7fb5');
    poly(ctx, [[136, 330], [138, 306], [156, 306], [158, 330]], '#fff6e8');
    circ(ctx, 147, 282, 14, '#c98a5e');
    ell(ctx, 147, 268, 21, 6, alt('hat') ? '#7b5ea7' : '#ffb703');
    poly(ctx, [[133, 268], [136, 252], [158, 252], [161, 268]], alt('hat') ? '#7b5ea7' : '#ffb703');
    fillRect(ctx, 134, 262, 26, 6, alt('hat') ? '#5e4485' : '#e07a2e');
    circ(ctx, 142, 281, 1.9, '#33302e'); circ(ctx, 152, 281, 1.9, '#33302e');
    ctx.beginPath(); ctx.arc(147, 286, 5.5, 0.25, Math.PI - 0.25);
    ctx.strokeStyle = '#8a5a3a'; ctx.lineWidth = 2; ctx.stroke();
    seg(ctx, 132, 306, 112, 322, '#4a7fb5', 9);
    seg(ctx, 162, 306, 182, 320, '#4a7fb5', 9);
    circ(ctx, 110, 323, 5.5, '#c98a5e'); circ(ctx, 184, 321, 5.5, '#c98a5e');
    crateOf(36, 306, '#f4842e', true);                                     // oranges
    // Difference: red apples become yellow lemons.
    crateOf(104, 306, alt('fruit') ? '#ffd60a' : '#d90429', true);
    crateOf(168, 306, '#90be6d', false);                                   // pears
    // Hanging scales + sacks beside the left stall.
    seg(ctx, 44, 252, 44, 272, '#7a4e28', 2.4);
    poly(ctx, [[30, 286], [58, 286], [44, 272]], '#b08968');
    ell(ctx, 44, 286, 15, 4.5, '#8a6a4e');
    circ(ctx, 38, 280, 6, '#f4842e'); circ(ctx, 50, 280, 6, '#d90429');
    // Right stall — flowers and bread.
    stall(348, 188, '#2a9d8f');
    // Round hanging sign. Difference: pretzel becomes a coffee cup.
    seg(ctx, 442, 196, 442, 176, '#7a4e28', 3);
    circ(ctx, 442, 158, 25, '#fff6e8');
    ctx.beginPath(); ctx.arc(442, 158, 25, 0, Math.PI * 2);
    ctx.strokeStyle = '#8a5a3a'; ctx.lineWidth = 4; ctx.stroke();
    if (!alt('sign')) {
      ctx.beginPath(); ctx.arc(442, 160, 12, 0, Math.PI * 2);
      ctx.strokeStyle = '#b06a2e'; ctx.lineWidth = 7; ctx.stroke();
      seg(ctx, 434, 150, 450, 170, '#b06a2e', 6);
      seg(ctx, 450, 150, 434, 170, '#b06a2e', 6);
      circ(ctx, 436, 152, 1.8, '#fff6e8'); circ(ctx, 448, 166, 1.8, '#fff6e8'); circ(ctx, 442, 146, 1.8, '#fff6e8');
    } else {
      poly(ctx, [[430, 148], [454, 148], [450, 172], [434, 172]], '#4a7fb5');
      fillRect(ctx, 428, 143, 28, 6, '#3d6a96');
      seg(ctx, 454, 154, 462, 158, '#4a7fb5', 4);
      seg(ctx, 462, 158, 453, 165, '#4a7fb5', 4);
      ctx.beginPath(); ctx.arc(438, 136, 4, Math.PI, Math.PI * 2);
      ctx.strokeStyle = '#b08968'; ctx.lineWidth = 2.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(448, 136, 4, Math.PI, Math.PI * 2); ctx.stroke();
    }
    // Flower buckets. Difference: pink blooms become purple.
    const bucket = (x, bloom) => {
      poly(ctx, [[x, 322], [x + 34, 322], [x + 29, 292], [x + 5, 292]], '#7a8a99');
      fillRect(ctx, x - 2, 288, 38, 7, '#5f7182');
      const spots = [[6, 278], [17, 268], [28, 278], [11, 258], [24, 256], [17, 282]];
      for (const [dx, dy] of spots) {
        seg(ctx, x + 17, 292, x + dx, dy + 6, '#5a9e6f', 2.6);
        for (let p = 0; p < 5; p++) {
          const a = p / 5 * Math.PI * 2;
          circ(ctx, x + dx + Math.cos(a) * 5, dy + Math.sin(a) * 5, 4.6, bloom);
        }
        circ(ctx, x + dx, dy, 3.6, '#ffd166');
      }
    };
    bucket(360, alt('flowers') ? '#9d4edd' : '#fb7185');
    bucket(404, '#ffb703');
    // Bread shelf on the right stall.
    fillRect(ctx, 452, 300, 76, 7, '#8a5a3a');
    const loaf = (x, y, s) => {
      ell(ctx, x, y, 15 * s, 9 * s, '#e0aa72');
      ell(ctx, x, y - 3 * s, 13 * s, 7 * s, '#f0c08a');
      seg(ctx, x - 7 * s, y - 7 * s, x - 3 * s, y - 3 * s, '#c98a5a', 2.2);
      seg(ctx, x, y - 8 * s, x + 4 * s, y - 4 * s, '#c98a5a', 2.2);
      seg(ctx, x + 7 * s, y - 7 * s, x + 11 * s, y - 3 * s, '#c98a5a', 2.2);
    };
    loaf(470, 292, 1); loaf(502, 292, 1); loaf(486, 276, 0.92);
    crateOf(458, 306, '#e07a5f', false);
    // Cobbled street.
    fillRect(ctx, 0, 376, PW, PH - 376, gradV(ctx, 376, PH, [[0, '#d9c3a5'], [1, '#b89a78']]));
    const cob = rng(1357);
    for (let row = 0; row < 4; row++) {
      const y = 388 + row * 18, h = 9 + row * 2.4;
      for (let x = -10 + (row % 2) * 22; x < PW; x += 46) {
        ell(ctx, x + 20 + cob() * 6, y, 21, h, row % 2 ? 'rgba(255,244,220,0.35)' : 'rgba(140,110,80,0.28)');
      }
    }
    ell(ctx, 280, 384, 300, 10, 'rgba(90,60,40,0.16)');
    // Bicycle leaning centre-left. Difference: basket flowers missing.
    const wheel = (x, y) => {
      ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2);
      ctx.strokeStyle = '#3d4a52'; ctx.lineWidth = 4.4; ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        seg(ctx, x, y, x + Math.cos(a) * 23, y + Math.sin(a) * 23, 'rgba(90,110,125,0.75)', 1.6);
      }
      circ(ctx, x, y, 4, '#3d4a52');
    };
    ell(ctx, 252, 438, 74, 7, 'rgba(90,60,40,0.25)');
    wheel(208, 412); wheel(296, 412);
    seg(ctx, 208, 412, 244, 378, '#e4572e', 5);
    seg(ctx, 244, 378, 288, 382, '#e4572e', 5);
    seg(ctx, 288, 382, 296, 412, '#e4572e', 5);
    seg(ctx, 244, 378, 252, 412, '#e4572e', 5);
    seg(ctx, 252, 412, 208, 412, '#c94a24', 4.4);
    seg(ctx, 252, 412, 288, 382, '#c94a24', 4.4);
    circ(ctx, 252, 412, 7, '#3d4a52');
    seg(ctx, 244, 378, 240, 366, '#3d4a52', 4);
    ell(ctx, 238, 364, 11, 4.5, '#6e4a34');
    seg(ctx, 288, 382, 292, 364, '#3d4a52', 4);
    ctx.beginPath(); ctx.arc(296, 362, 8, Math.PI * 0.9, Math.PI * 2.1);
    ctx.strokeStyle = '#3d4a52'; ctx.lineWidth = 4; ctx.stroke();
    poly(ctx, [[296, 380], [326, 380], [320, 356], [302, 356]], '#b08968');
    seg(ctx, 298, 368, 324, 368, 'rgba(90,60,35,0.6)', 2.4);
    seg(ctx, 300, 360, 322, 360, 'rgba(90,60,35,0.6)', 2.4);
    if (!alt('basket')) {
      const cols = ['#fb7185', '#ffb703', '#e4572e', '#ffd166', '#fb7185'];
      for (let i = 0; i < 5; i++) {
        circ(ctx, 303 + i * 5, 352 - (i % 2) * 5, 5, cols[i]);
        circ(ctx, 303 + i * 5, 352 - (i % 2) * 5, 2, '#fff6e8');
      }
      ell(ctx, 310, 356, 9, 4, '#5a9e6f');
    }
    // Little dog waiting by the flower stall. Difference: back spot.
    ell(ctx, 392, 440, 34, 6, 'rgba(90,60,40,0.25)');
    ell(ctx, 390, 420, 26, 15, '#f4ead8');
    if (!alt('dog')) ell(ctx, 382, 414, 11, 8, '#b06a2e');
    circ(ctx, 416, 408, 13, '#f4ead8');
    ell(ctx, 408, 400, 6, 11, '#b06a2e', 0.35);
    ell(ctx, 428, 413, 8, 6, '#f4ead8');
    circ(ctx, 435, 410, 3.4, '#33302e');
    circ(ctx, 419, 405, 2.2, '#33302e');
    seg(ctx, 406, 416, 420, 420, '#e4572e', 5);
    circ(ctx, 414, 422, 3.4, '#ffd166');
    seg(ctx, 366, 412, 352, 398, '#f4ead8', 7);
    seg(ctx, 376, 430, 376, 442, '#e8dcc4', 8);
    seg(ctx, 404, 430, 404, 442, '#e8dcc4', 8);
    // Pigeons + potted plants in the foreground.
    const pigeon = (x, y, s) => {
      ell(ctx, x, y, 13 * s, 9 * s, '#8d99ae');
      ell(ctx, x - 3 * s, y - 2 * s, 8 * s, 6 * s, '#a8b6c8');
      circ(ctx, x + 12 * s, y - 8 * s, 6 * s, '#6e7f96');
      poly(ctx, [[x + 17 * s, y - 8 * s], [x + 23 * s, y - 6 * s], [x + 17 * s, y - 4 * s]], '#f4842e');
      circ(ctx, x + 13 * s, y - 9 * s, 1.6 * s, '#26222e');
      poly(ctx, [[x - 12 * s, y - 3 * s], [x - 24 * s, y - 8 * s], [x - 22 * s, y + 3 * s]], '#6e7f96');
      seg(ctx, x - 2 * s, y + 8 * s, x - 2 * s, y + 13 * s, '#e07a5f', 2);
      seg(ctx, x + 4 * s, y + 8 * s, x + 4 * s, y + 13 * s, '#e07a5f', 2);
    };
    pigeon(96, 420, 1); pigeon(142, 436, 0.85);
    const pot = (x, y) => {
      poly(ctx, [[x - 15, y], [x + 15, y], [x + 11, y + 24], [x - 11, y + 24]], '#c96f4a');
      fillRect(ctx, x - 17, y - 6, 34, 9, '#b5524a');
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.42;
        ell(ctx, x + Math.cos(a) * 17, y - 14 + Math.sin(a) * 15, 6, 11, i % 2 ? '#5a9e6f' : '#47855a', a + Math.PI / 2);
      }
      circ(ctx, x - 8, y - 22, 4.4, '#fb7185'); circ(ctx, x + 9, y - 26, 4.4, '#ffb703');
    };
    pot(40, 404); pot(524, 400);
    const vg = ctx.createRadialGradient(280, 226, 260, 280, 226, 440);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(90,55,25,0.18)');
    fillRect(ctx, 0, 0, PW, PH, vg);
  }

  /* ============================================================ SCENE 3
   * The Cozy Bakery — 10 differences.
   */
  function paintBakery(ctx, alt) {
    // Warm plaster wall with a subtle damask dot pattern + wainscot.
    fillRect(ctx, 0, 0, PW, 452, gradV(ctx, 0, 452, [[0, '#f7e3c3'], [0.7, '#f2d5ae'], [1, '#e8c69a']]));
    const dots = rng(2468);
    ctx.globalAlpha = 0.16;
    for (let i = 0; i < 130; i++) circ(ctx, dots() * PW, dots() * 330, 3.2, '#d9a86c');
    ctx.globalAlpha = 1;
    fillRect(ctx, 0, 300, PW, 14, '#b08968');
    fillRect(ctx, 0, 314, PW, 62, '#e6c298');
    for (let x = 14; x < PW; x += 72) {
      rr(ctx, x, 324, 52, 42, 5);
      ctx.strokeStyle = 'rgba(160,115,70,0.55)'; ctx.lineWidth = 2.6; ctx.stroke();
    }
    // Floorboards.
    fillRect(ctx, 0, 376, PW, 76, gradV(ctx, 376, 452, [[0, '#c98a5a'], [1, '#a8703f']]));
    for (let i = 0; i < 5; i++) seg(ctx, 0, 388 + i * 16, PW, 388 + i * 16, 'rgba(110,70,35,0.5)', 2.2);
    for (let i = 0; i < 9; i++) seg(ctx, 30 + i * 66, 376, 6 + i * 72, 452, 'rgba(110,70,35,0.35)', 2);
    // Arched window, left, looking onto morning hills.
    const winPath = () => {
      ctx.beginPath();
      ctx.moveTo(48, 268); ctx.lineTo(48, 118);
      ctx.arc(122, 118, 74, Math.PI, 0);
      ctx.lineTo(196, 268); ctx.closePath();
    };
    ctx.save(); winPath(); ctx.clip();
    fillRect(ctx, 40, 36, 164, 240, gradV(ctx, 36, 268, [[0, '#a8d8ea'], [0.6, '#d8f0e8'], [1, '#fdeec9']]));
    glow(ctx, 164, 86, 52, 'rgba(255,220,140,0.8)');
    circ(ctx, 164, 86, 19, '#ffd166');
    // Difference: a little cloud drifts away on the right picture.
    if (!alt('cloud')) cloud(ctx, 104, 92, 0.62, 'rgba(255,255,255,0.95)');
    cloud(ctx, 66, 140, 0.45, 'rgba(255,255,255,0.8)');
    poly(ctx, [[40, 268], [40, 216], [96, 192], [150, 222], [204, 206], [204, 268]], '#90be6d');
    poly(ctx, [[40, 268], [40, 240], [110, 224], [204, 244], [204, 268]], '#6aa84f');
    const tree = (x, y, s) => {
      fillRect(ctx, x - 3 * s, y, 6 * s, 18 * s, '#7a4e28');
      circ(ctx, x, y - 12 * s, 15 * s, '#47855a');
      circ(ctx, x - 11 * s, y - 4 * s, 10 * s, '#5a9e6f');
      circ(ctx, x + 11 * s, y - 4 * s, 10 * s, '#5a9e6f');
      circ(ctx, x - 5 * s, y - 14 * s, 2.6 * s, '#fb7185');
      circ(ctx, x + 7 * s, y - 8 * s, 2.6 * s, '#fb7185');
    };
    tree(74, 238, 1); tree(172, 246, 0.8);
    gull(ctx, 92, 128, 0.6, '#5a7a96');
    ctx.restore();
    winPath(); ctx.strokeStyle = '#8a5a3a'; ctx.lineWidth = 9; ctx.stroke();
    seg(ctx, 122, 46, 122, 268, '#8a5a3a', 6);
    seg(ctx, 48, 178, 196, 178, '#8a5a3a', 6);
    fillRect(ctx, 38, 266, 168, 13, '#a8703f');
    fillRect(ctx, 38, 266, 168, 4, '#c98a5a');
    // Curtains. Difference: gingham coral vs teal.
    const curtainCol = alt('curtain') ? '#2a9d8f' : '#e07a5f';
    const curtain = (x, flip) => {
      ctx.beginPath();
      ctx.moveTo(x, 52);
      ctx.quadraticCurveTo(x + flip * 34, 110, x + flip * 12, 190);
      ctx.quadraticCurveTo(x + flip * 26, 232, x + flip * 30, 262);
      ctx.lineTo(x + flip * 4, 262);
      ctx.quadraticCurveTo(x - flip * 4, 150, x, 52);
      ctx.closePath();
      ctx.fillStyle = curtainCol; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.globalAlpha = 0.28;
      for (let i = 0; i < 6; i++) fillRect(ctx, x - 6 + i * 9, 44, 4.5, 226, '#ffffff');
      for (let i = 0; i < 12; i++) fillRect(ctx, x - 8, 52 + i * 19, 52, 4.5, '#ffffff');
      ctx.restore(); ctx.globalAlpha = 1;
      ell(ctx, x + flip * 17, 196, 12, 6, '#b08968', flip * 0.5);
    };
    curtain(50, 1); curtain(194, -1);
    seg(ctx, 36, 48, 208, 48, '#8a5a3a', 6);
    circ(ctx, 34, 48, 6, '#b08968'); circ(ctx, 210, 48, 6, '#b08968');
    // Cat asleep-ish on the sill + a tiny plant.
    sittingCat(ctx, 158, 252, 0.62, '#5a4a72', '#f7ead0', null);
    poly(ctx, [[62, 266], [86, 266], [81, 246], [67, 246]], '#c96f4a');
    fillRect(ctx, 60, 241, 28, 8, '#b5524a');
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.5;
      ell(ctx, 74 + Math.cos(a) * 13, 234 + Math.sin(a) * 12, 4.6, 9, i % 2 ? '#5a9e6f' : '#47855a', a + Math.PI / 2);
    }
    // Chalk menu board. Difference: the chalk drawing changes.
    rr(ctx, 232, 58, 128, 104, 8); ctx.fillStyle = '#8a5a3a'; ctx.fill();
    rr(ctx, 240, 66, 112, 88, 5); ctx.fillStyle = '#3d4a44'; ctx.fill();
    ctx.fillStyle = '#f7ead0';
    ctx.font = '700 17px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('· MENU ·', 296, 82);
    seg(ctx, 258, 94, 334, 94, 'rgba(247,234,208,0.6)', 1.8);
    ctx.font = '12.5px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'left';
    ctx.fillText('sourdough', 250, 107);
    ctx.fillText('berry tart', 250, 123);
    ctx.fillText('cocoa', 250, 139);
    ctx.textAlign = 'right';
    ctx.fillText('4', 344, 107); ctx.fillText('5', 344, 123);
    if (!alt('menu')) {
      // chalk croissant, bottom-right of the board
      ctx.beginPath(); ctx.arc(322, 140, 10, Math.PI * 0.15, Math.PI * 0.95);
      ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
      seg(ctx, 315, 133, 317, 142, 'rgba(61,74,68,0.8)', 2);
      seg(ctx, 329, 133, 327, 142, 'rgba(61,74,68,0.8)', 2);
    } else {
      // chalk cupcake with a cherry
      poly(ctx, [[311, 137], [333, 137], [329, 151], [315, 151]], '#fb7185');
      ell(ctx, 322, 134, 12, 7.5, '#f7ead0');
      circ(ctx, 322, 125, 4.4, '#d90429');
      seg(ctx, 322, 121, 326, 115, '#5a9e6f', 2.2);
    }
    // Framed print of the harbor on the middle wall.
    rr(ctx, 248, 196, 96, 72, 6); ctx.fillStyle = '#8a5a3a'; ctx.fill();
    rr(ctx, 255, 203, 82, 58, 4);
    ctx.fillStyle = gradV(ctx, 203, 261, [[0, '#4b3a75'], [0.62, '#e07f5f'], [0.64, '#2e3a6e'], [1, '#1f2a52']]);
    ctx.fill();
    circ(ctx, 312, 232, 10, '#ffd9a0');
    poly(ctx, [[272, 244], [272, 218], [290, 244]], '#f7ead0');
    poly(ctx, [[262, 246], [296, 246], [290, 254], [268, 254]], '#8a4a52');
    seg(ctx, 272, 214, 272, 246, '#5a4030', 2.6);
    circ(ctx, 268, 214, 4.5, '#f7ead0');
    // Pendant lamps. Difference: the middle shade changes colour.
    const lamp = (x, shade) => {
      seg(ctx, x, 0, x, 44, '#6e4a34', 3);
      glow(ctx, x, 74, 52, 'rgba(255,214,140,0.5)');
      poly(ctx, [[x - 26, 72], [x + 26, 72], [x + 11, 42], [x - 11, 42]], shade);
      ell(ctx, x, 72, 26, 6, 'rgba(0,0,0,0.16)');
      circ(ctx, x, 76, 7, '#ffe9bf');
    };
    lamp(262, '#e07a5f');
    lamp(372, alt('lamp') ? '#7b5ea7' : '#2a9d8f');
    lamp(482, '#e07a5f');
    // Wall clock. Difference: the time jumps from ten past to half past.
    circ(ctx, 486, 128, 30, '#fff6e8');
    ctx.beginPath(); ctx.arc(486, 128, 30, 0, Math.PI * 2);
    ctx.strokeStyle = '#8a5a3a'; ctx.lineWidth = 6; ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      circ(ctx, 486 + Math.cos(a) * 23, 128 + Math.sin(a) * 23, i % 3 ? 1.8 : 3, '#8a5a3a');
    }
    seg(ctx, 486, 128, 486 - 11, 128 - 9, '#3d3436', 4.4);                // hour hand ~10
    if (!alt('clock')) seg(ctx, 486, 128, 486 + 8, 128 - 17, '#3d3436', 3.2);
    else seg(ctx, 486, 128, 486, 128 + 19, '#3d3436', 3.2);
    circ(ctx, 486, 128, 3.6, '#e4572e');
    // Shelves of jars and loaves, right wall.
    const shelf = (y) => {
      fillRect(ctx, 392, y, 148, 8, '#8a5a3a');
      fillRect(ctx, 392, y, 148, 3, '#a8703f');
      poly(ctx, [[402, y + 8], [414, y + 8], [402, y + 22]], '#6e4a34');
      poly(ctx, [[518, y + 8], [530, y + 8], [530, y + 22]], '#6e4a34');
    };
    const jar = (x, y, fill, lid) => {
      rr(ctx, x, y - 34, 26, 34, 6); ctx.fillStyle = fill; ctx.fill();
      rr(ctx, x + 4, y - 30, 7, 26, 3); ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fill();
      fillRect(ctx, x - 2, y - 41, 30, 9, lid);
      ell(ctx, x + 13, y - 17, 8, 6, 'rgba(255,246,232,0.85)');
    };
    shelf(216); shelf(282);
    jar(402, 216, '#e4572e', '#8a5a3a');
    // Difference: the middle jam jar turns from berry red to marmalade.
    jar(438, 216, alt('jar') ? '#f4842e' : '#c9184a', '#8a5a3a');
    jar(474, 216, '#90be6d', '#8a5a3a');
    // Stacked bowls + a teapot on the top shelf's end.
    ell(ctx, 522, 210, 16, 7, '#4a7fb5');
    ell(ctx, 522, 200, 14, 6.5, '#7fb3d5');
    ell(ctx, 522, 191, 12, 6, '#a8d8ea');
    const loaf = (x, y, s, col) => {
      ell(ctx, x, y, 20 * s, 11 * s, col || '#e0aa72');
      ell(ctx, x, y - 4 * s, 17 * s, 8 * s, '#f0c08a');
      seg(ctx, x - 9 * s, y - 9 * s, x - 4 * s, y - 4 * s, '#c98a5a', 2.4);
      seg(ctx, x, y - 10 * s, x + 5 * s, y - 5 * s, '#c98a5a', 2.4);
      seg(ctx, x + 9 * s, y - 9 * s, x + 14 * s, y - 4 * s, '#c98a5a', 2.4);
    };
    loaf(420, 272, 1); loaf(466, 272, 1, '#d99a5b'); loaf(512, 272, 0.94);
    loaf(443, 250, 0.9, '#c98a5a');
    // Bunting under the ceiling line.
    const buntCols = ['#e07a5f', '#ffd166', '#2a9d8f', '#fb7185', '#7b5ea7'];
    ctx.beginPath(); ctx.moveTo(216, 26);
    ctx.quadraticCurveTo(380, 62, 544, 22);
    ctx.strokeStyle = 'rgba(110,74,52,0.8)'; ctx.lineWidth = 1.8; ctx.stroke();
    for (let i = 0; i < 11; i++) {
      const t = (i + 0.5) / 11;
      const x = (1 - t) * (1 - t) * 216 + 2 * (1 - t) * t * 380 + t * t * 544;
      const y = (1 - t) * (1 - t) * 26 + 2 * (1 - t) * t * 62 + t * t * 22;
      poly(ctx, [[x - 11, y], [x + 11, y], [x, y + 20]], buntCols[i % buntCols.length]);
    }
    // Glass counter with cakes, bottom-right.
    ell(ctx, 398, 442, 150, 9, 'rgba(90,55,25,0.28)');
    fillRect(ctx, 262, 356, 272, 82, '#8a5a3a');
    for (let i = 0; i < 4; i++) {
      rr(ctx, 276 + i * 66, 392, 54, 36, 5);
      ctx.strokeStyle = 'rgba(70,42,20,0.6)'; ctx.lineWidth = 2.6; ctx.stroke();
    }
    fillRect(ctx, 254, 346, 288, 13, '#6e4a34');
    fillRect(ctx, 254, 346, 288, 4, '#8a5a3a');
    // Cakes inside the glass.
    const cake = (x, base, w, layers, cherry) => {
      let y = base;
      for (let i = 0; i < layers.length; i++) {
        const lw = w - i * 14, lh = 17;
        rr(ctx, x - lw / 2, y - lh, lw, lh, 4); ctx.fillStyle = layers[i]; ctx.fill();
        for (let d = 0; d < 5; d++) {
          circ(ctx, x - lw / 2 + 8 + d * (lw - 16) / 4, y - lh + 3, 4.4, '#fff6e8');
        }
        y -= lh;
      }
      if (cherry) {
        seg(ctx, x, y - 4, x + 5, y - 13, '#47855a', 2.2);
        circ(ctx, x, y - 4, 6, '#d90429');
        circ(ctx, x - 2, y - 6, 2, 'rgba(255,255,255,0.7)');
      }
      ell(ctx, x, base + 3, w / 2 + 8, 5, '#e8dcc4');
    };
    cake(312, 344, 74, ['#f4a7b9', '#fb7185'], true);
    // Difference: the tall cake loses its cherry.
    cake(398, 344, 84, ['#8a5a3a', '#a8703f', '#c98a5a'], !alt('cherry'));
    cake(482, 344, 70, ['#a8d8ea', '#7fb3d5'], true);
    // Glass sheen + frame.
    rr(ctx, 262, 282, 272, 66, 8);
    ctx.fillStyle = 'rgba(200,232,240,0.20)'; ctx.fill();
    poly(ctx, [[292, 348], [348, 282], [386, 282], [330, 348]], 'rgba(255,255,255,0.20)');
    poly(ctx, [[430, 348], [486, 282], [508, 282], [452, 348]], 'rgba(255,255,255,0.14)');
    rr(ctx, 262, 282, 272, 66, 8);
    ctx.strokeStyle = '#6e4a34'; ctx.lineWidth = 5; ctx.stroke();
    seg(ctx, 353, 282, 353, 348, '#6e4a34', 4);
    seg(ctx, 444, 282, 444, 348, '#6e4a34', 4);
    // Rug under the table. Difference: centre stripe colour.
    ell(ctx, 140, 430, 128, 21, '#c96f4a');
    ell(ctx, 140, 430, 108, 16.5, '#e07a5f');
    ell(ctx, 140, 430, 84, 12, alt('rug') ? '#2a9d8f' : '#ffd166');
    ell(ctx, 140, 430, 52, 7.5, '#f7ead0');
    // Café table with teapot and cups, bottom-left.
    ell(ctx, 138, 444, 86, 8, 'rgba(90,55,25,0.28)');
    seg(ctx, 138, 362, 138, 432, '#6e4a34', 8);
    poly(ctx, [[104, 436], [172, 436], [156, 424], [120, 424]], '#6e4a34');
    ell(ctx, 138, 360, 84, 15, '#fff6e8');
    ell(ctx, 138, 356, 84, 15, '#ffffff');
    ctx.beginPath(); ctx.ellipse(138, 356, 84, 15, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#e0cdb2'; ctx.lineWidth = 2.4; ctx.stroke();
    // Difference: teapot coral vs plum.
    const potCol = alt('teapot') ? '#7b5ea7' : '#e4572e';
    ell(ctx, 108, 340, 24, 17, potCol);
    ell(ctx, 108, 330, 15, 8, potCol);
    circ(ctx, 108, 321, 5, '#6e4a34');
    poly(ctx, [[86, 338], [66, 326], [70, 316], [90, 330]], potCol);
    ctx.beginPath(); ctx.arc(134, 338, 11, -1.2, 1.2);
    ctx.strokeStyle = potCol; ctx.lineWidth = 6; ctx.stroke();
    ell(ctx, 100, 334, 8, 5, 'rgba(255,255,255,0.35)', -0.4);
    const cup = (x, y, col) => {
      ell(ctx, x, y + 9, 15, 4, '#e8dcc4');
      poly(ctx, [[x - 11, y - 6], [x + 11, y - 6], [x + 8, y + 8], [x - 8, y + 8]], col);
      ell(ctx, x, y - 6, 11, 3.6, '#8a5a3a');
      ctx.beginPath(); ctx.arc(x + 13, y + 1, 5.5, -1.2, 1.2);
      ctx.strokeStyle = col; ctx.lineWidth = 3.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(x - 3, y - 16, 4, Math.PI, Math.PI * 2);
      ctx.strokeStyle = 'rgba(160,140,120,0.65)'; ctx.lineWidth = 2.2; ctx.stroke();
    };
    cup(152, 346, '#2a9d8f');
    // Difference: the second cup is missing.
    if (!alt('cup')) cup(190, 352, '#fb7185');
    // Plate of croissants on the table.
    ell(ctx, 128, 362, 26, 6, '#e8dcc4');
    ctx.beginPath(); ctx.arc(120, 356, 10, Math.PI * 0.1, Math.PI * 0.9);
    ctx.strokeStyle = '#d99a5b'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(140, 358, 9, Math.PI * 0.1, Math.PI * 0.9);
    ctx.strokeStyle = '#e0aa72'; ctx.stroke();
    // Two chairs.
    const chair = (x, flip) => {
      seg(ctx, x, 372, x, 436, '#7a4e28', 6);
      seg(ctx, x + flip * 40, 396, x + flip * 40, 436, '#7a4e28', 6);
      fillRect(ctx, Math.min(x, x + flip * 44) - 2, 390, 48, 9, '#a8703f');
      rr(ctx, x - 4, 338, 9, 56, 4); ctx.fillStyle = '#8a5a3a'; ctx.fill();
      ctx.fillStyle = '#a8703f';
      if (flip > 0) ctx.fillRect(x, 344, 30, 8); else ctx.fillRect(x - 30, 344, 30, 8);
      if (flip > 0) ctx.fillRect(x, 362, 30, 8); else ctx.fillRect(x - 30, 362, 30, 8);
      ell(ctx, x + flip * 20, 388, 21, 6, '#e07a5f');
    };
    chair(52, 1); chair(228, -1);
    // Hanging plant, top-left corner.
    seg(ctx, 26, 0, 26, 34, '#6e4a34', 2.6);
    poly(ctx, [[8, 34], [44, 34], [38, 58], [14, 58]], '#c96f4a');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ell(ctx, 26 + Math.cos(a) * 17, 36 + Math.sin(a) * 10 - 4, 5, 10, i % 2 ? '#5a9e6f' : '#47855a', a);
    }
    const vg = ctx.createRadialGradient(280, 226, 270, 280, 226, 445);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(110,70,35,0.20)');
    fillRect(ctx, 0, 0, PW, PH, vg);
  }

  /* ------------------------------------------------------ scene table */
  const SCENES = [
    {
      id: 'harbor',
      title: 'Lantern Harbor at Dusk',
      place: 'Scene 1 · the waterfront',
      paint: paintHarbor,
      diffs: [
        { id: 'moon', x: 72, y: 62, r: 32, label: 'The moon is full' },
        { id: 'gull', x: 238, y: 84, r: 27, label: 'A gull has flown off' },
        { id: 'lantern', x: 161, y: 169, r: 25, label: 'One lantern is unlit' },
        { id: 'window', x: 151, y: 238, r: 25, label: 'A house window went dark' },
        { id: 'lighthouse', x: 510, y: 217, r: 27, label: 'The lighthouse stripes changed' },
        { id: 'sail', x: 276, y: 290, r: 37, label: 'The sail changed colour' },
        { id: 'boat-lantern', x: 394, y: 330, r: 27, label: 'The rowboat lantern is gone' },
        { id: 'cat', x: 140, y: 392, r: 31, label: 'The dock cat changed colour' },
      ],
    },
    {
      id: 'market',
      title: 'Morning Market Street',
      place: 'Scene 2 · the old town',
      paint: paintMarket,
      diffs: [
        { id: 'shutters', x: 237, y: 199, r: 25, label: 'The shutters turned plum' },
        { id: 'bunting', x: 150, y: 154, r: 25, label: 'One bunting flag is blue' },
        { id: 'awning', x: 70, y: 226, r: 29, label: 'The awning stripes changed' },
        { id: 'hat', x: 147, y: 260, r: 25, label: 'The vendor changed hats' },
        { id: 'fruit', x: 134, y: 300, r: 31, label: 'Apples became lemons' },
        { id: 'sign', x: 442, y: 158, r: 31, label: 'The sign shows a coffee cup' },
        { id: 'flowers', x: 377, y: 272, r: 31, label: 'The blooms turned purple' },
        { id: 'basket', x: 311, y: 362, r: 27, label: 'The bicycle basket is empty' },
        { id: 'dog', x: 382, y: 414, r: 29, label: 'The dog lost its spot' },
      ],
    },
    {
      id: 'bakery',
      title: 'The Cozy Bakery',
      place: 'Scene 3 · inside, warm',
      paint: paintBakery,
      diffs: [
        { id: 'cloud', x: 104, y: 92, r: 29, label: 'A cloud drifted away' },
        { id: 'curtain', x: 66, y: 150, r: 31, label: 'The curtains changed colour' },
        { id: 'menu', x: 322, y: 138, r: 25, label: 'The chalk drawing changed' },
        { id: 'lamp', x: 372, y: 58, r: 29, label: 'The middle lamp shade changed' },
        { id: 'clock', x: 486, y: 128, r: 33, label: 'The clock jumped ahead' },
        { id: 'jar', x: 451, y: 198, r: 25, label: 'The jam became marmalade' },
        { id: 'cherry', x: 398, y: 292, r: 27, label: 'The tall cake lost its cherry' },
        { id: 'teapot', x: 108, y: 338, r: 31, label: 'The teapot changed colour' },
        { id: 'cup', x: 190, y: 352, r: 25, label: 'A cup is missing' },
        { id: 'rug', x: 76, y: 430, r: 27, label: 'The rug stripe changed' },
      ],
    },
  ];

  return { PW, PH, SCENES, helpers: { rr, circ, ell, poly, seg, sparkle, glow } };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = TwinScenes;
