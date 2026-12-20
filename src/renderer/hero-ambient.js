/*
 * Creator Client - zywe tlo na ekranie glownym (od 0.15.4).
 *
 * Rysuje nad tlem hero (#hero-bg-a / #hero-bg-b) animowana warstwe:
 *   Overworld (birch): kolyszace sie kwiatki i trawa, spadajace liscie, pylki w slonecznych promieniach.
 *   Nether: plynaca lawa, pulsujace magmowe bloki, iskry, kolyszace sie pnacza i korzenie.
 *   Latajacy stworek: jesli w img/fx/ jest plik z grafika (blaze.png, bee.png), co jakis czas przelatuje przez scene.
 *
 * Wymaga tylko plikow w img/fx/. Nie zmienia app.bundle.js: wystarczy dodac
 *   <script src="hero-ambient.js"></script>
 * po app.bundle.js w index.html. Jesli czegos brakuje, zostaje zwykle (nieruchome) tlo z CSS.
 */
(function () {
  'use strict';

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var IW = 1600, IH = 648;          // rozmiar obrazkow tla
  var DIR = 'img/fx/';
  var FPS = 30;
  var SWAY = 1.7;                   // ogolna sila kolysania roslin

  // ---------- pomocnicze ----------
  function loadImg(src) {
    return new Promise(function (res) {
      var i = new Image();
      i.onload = function () { res(i); };
      i.onerror = function () { res(null); };
      i.src = src;
    });
  }
  function hash(x, y) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function sm(t) { return t * t * (3 - 2 * t); }
  function vnoise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), u = sm(x - xi), v = sm(y - yi);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y) { return vnoise(x, y) * 0.65 + vnoise(x * 2.1 + 17.3, y * 2.1 + 5.1) * 0.35; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // ---------- dane scen ----------
  // sprite: [x, y, w, h, atlasX, atlasY, amplituda, rodzaj]  rodzaj: 0 kwiat, 1 trawa, 2 krzak, 3 pnacze (zaczepione u gory)
  var BIRCH_SWAY = [[0,128,78,169,0,0,4,2],[56,226,45,71,80,0,5,0],[102,222,36,75,127,0,5,0],[176,176,42,60,165,0,4,0],[236,70,76,77,209,0,5,0],[316,76,68,71,287,0,5,0],[408,90,59,57,357,0,5,0],[408,163,49,73,418,0,5,0],[508,148,64,88,0,171,5,0],[164,318,48,68,66,171,6,1],[212,318,48,68,116,171,6,1],[164,404,48,72,166,171,6,1],[212,404,50,72,216,171,6,1],[260,396,39,80,268,171,5,0],[301,396,39,80,309,171,5,0],[256,498,44,68,350,171,6,1],[300,498,30,68,396,171,6,1],[330,490,42,76,428,171,5,0],[373,503,41,63,0,261,5,0],[446,492,48,74,43,261,6,1],[494,492,48,74,93,261,6,1],[542,492,48,74,143,261,6,1],[598,526,29,40,193,261,6,1],[940,472,116,94,224,261,4,0],[1056,500,54,66,342,261,6,1],[1110,500,54,66,398,261,6,1],[1164,500,54,66,454,261,6,1],[1218,500,54,66,0,357,6,1],[1272,500,56,66,56,357,6,1],[1328,398,81,76,114,357,5,0],[1446,398,58,76,197,357,5,0],[1504,388,65,86,257,357,5,0]];
  var NETHER_SWAY = [[196,14,94,202,0,0,7,3],[4,284,108,86,96,0,4,1],[230,428,104,66,206,0,4,1],[1308,218,110,72,312,0,4,1]];

  // lawa: [x, y, w, h, typ, predkosc]  typ: 0 spadajaca, 1 jezioro, 2 magma
  var LAVA = [
    [436, 0, 108, 216, 0, 5.0],
    [1020, 0, 76, 44, 0, 5.0],
    [1036, 150, 74, 246, 0, 4.6],
    [552, 388, 72, 84, 0, 3.6],
    [388, 200, 142, 42, 1, 1],
    [856, 372, 290, 62, 1, -1],
    [312, 450, 400, 92, 1, 1],
    [1300, 380, 300, 236, 2, 0]
  ];
  var LAVA_PAL = [[236,84,28],[247,98,35],[253,111,40],[255,124,44],[255,142,52],[255,172,74]];
  var EMBER_PTS = [[495,75],[460,99],[449,100],[1081,160],[1067,190],[1101,208],[412,213],[429,213],[397,216],[937,381],[954,381],[965,382],[878,383],[895,383],[912,383],[972,393],[989,393],[1006,393],[1023,393],[1040,393],[1116,393],[576,394],[593,394],[610,394],[399,455],[416,455],[449,455],[421,456],[560,465],[503,466],[466,467],[483,467],[529,467],[546,467],[352,478],[369,478],[386,478],[297,479],[598,505],[615,505],[632,505],[649,505],[666,505],[683,505],[700,505],[1435,390],[1512,390],[1566,390],[1443,416],[1521,416],[1491,422],[1364,498],[1416,498]];

  // Latajacy stworek. Grafike daje uzytkownik: img/fx/blaze.png, img/fx/bee.png.
  // Plik moze byc jedna klatka albo pozioma tasma klatek (szerokosc = n * wysokosc) - wtedy sie animuje.
  // flip: true, jesli grafika patrzy w prawo i ma sie odwracac w strone lotu.
  var FLYERS = {
    birch: { src: 'bee.png', height: 34, speed: [70, 100], band: [70, 250], bob: 9, jitter: 1.5, flip: true, glow: null, trail: null },
    nether: { src: 'blaze.png', height: 62, speed: [55, 80], band: [40, 230], bob: 14, jitter: 0, flip: false, glow: [255, 140, 40], trail: 'smoke' }
  };

  function toSprites(list) {
    return list.map(function (a) {
      return { x: a[0], y: a[1], w: a[2], h: a[3], ax: a[4], ay: a[5], amp: a[6], kind: a[7],
        ph: a[7] === 1 ? hash(7, a[1]) * 6.283 : hash(a[0], a[1]) * 6.283 };
    });
  }

  var SCENES = {
    birch: { still: 'birch-still.jpg', atlas: 'birch-sway.png', sprites: toSprites(BIRCH_SWAY) },
    nether: { still: 'nether-still.jpg', atlas: 'nether-sway.png', sprites: toSprites(NETHER_SWAY), lava: 'nether-lava.png' }
  };

  function loadScene(name) {
    var sc = SCENES[name];
    if (sc.loading) return sc.loading;
    var fl = FLYERS[name];
    sc.loading = Promise.all([
      loadImg(DIR + sc.still), loadImg(DIR + sc.atlas),
      sc.lava ? loadImg(DIR + sc.lava) : Promise.resolve(null),
      fl ? loadImg(DIR + fl.src) : Promise.resolve(null)
    ]).then(function (r) {
      if (!r[0] || !r[1]) { sc.failed = true; return; }
      sc.stillImg = r[0]; sc.atlasImg = r[1];
      if (r[2]) sc.lavaRegions = buildLava(r[2]);
      if (r[3]) sc.flyer = makeFlyer(fl, r[3]);
      sc.state = name === 'nether' ? netherState() : birchState();
      sc.ready = true;
    });
    return sc.loading;
  }

  // ---------- wiatr ----------
  var gust = { x: -9999, t0: 0, next: 4, str: 1 };
  function updateGust(t) {
    if (t > gust.next) { gust.t0 = t; gust.str = rnd(0.7, 1.2); gust.next = t + rnd(7, 13); }
    gust.x = -500 + (t - gust.t0) * 480;
  }
  function gustAt(x) { var d = (x - gust.x) / 280; return Math.exp(-d * d) * gust.str; }

  // ---------- kolysanie roslin ----------
  function swayDx(sp, f, t) {
    var w = sp.kind === 2 ? 0.8 : sp.kind === 3 ? 0.65 : sp.kind === 1 ? 1.45 : 1.15;
    var cx = sp.x + sp.w / 2;
    var s = Math.sin(t * w - cx * 0.004 + sp.ph) * 0.7 + Math.sin(t * w * 2.3 - cx * 0.009 + sp.ph * 1.7) * 0.3;
    var g = sp.kind === 3 ? 0 : gustAt(cx) * 1.3;
    return SWAY * sp.amp * Math.pow(f, 1.5) * (s + g);
  }

  function drawSprite(ctx, img, sp, M, t) {
    var top = M.oy + sp.y * M.k, bot = M.oy + (sp.y + sp.h) * M.k;
    var y0 = Math.floor(top), y1 = Math.ceil(bot);
    var step = Math.max(2, Math.round(M.k * 2));
    var runs = [];
    for (var y = y0; y < y1; y += step) {
      var ye = Math.min(y + step, y1);
      var rel = ((y + ye) / 2 - M.oy) / M.k - sp.y;
      var f = clamp(sp.kind === 3 ? rel / sp.h : (sp.h - rel) / sp.h, 0, 1);
      var dx = Math.round(swayDx(sp, f, t) * M.k * 4) / 4;
      var last = runs[runs.length - 1];
      if (last && last.dx === dx) last.y1 = ye; else runs.push({ y0: y, y1: ye, dx: dx });
    }
    var dxBase = M.ox + sp.x * M.k, dw = sp.w * M.k;
    for (var i = 0; i < runs.length; i++) {
      var r = runs[i];
      var sy0 = clamp((r.y0 - M.oy) / M.k, sp.y, sp.y + sp.h);
      var sy1 = clamp((r.y1 - M.oy) / M.k, sp.y, sp.y + sp.h);
      if (sy1 - sy0 <= 0.01) continue;
      ctx.drawImage(img, sp.ax, sp.ay + (sy0 - sp.y), sp.w, sy1 - sy0,
        dxBase + r.dx, M.oy + sy0 * M.k, dw, (sy1 - sy0) * M.k);
    }
  }

  // ---------- lawa ----------
  function buildLava(maskImg) {
    return LAVA.map(function (L, idx) {
      var r = { x: L[0], y: L[1], w: L[2], h: L[3], type: L[4], speed: L[5], idx: idx };
      r.mask = mk(r.w, r.h);
      r.mask.getContext('2d').drawImage(maskImg, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      r.work = mk(r.w, r.h);
      r.wctx = r.work.getContext('2d');
      r.cw = Math.ceil(r.w / 6); r.ch = Math.ceil(r.h / 6);
      r.cells = mk(r.cw, r.ch);
      r.cctx = r.cells.getContext('2d');
      r.data = r.cctx.createImageData(r.cw, r.ch);
      return r;
    });
  }

  function lavaColor(v) {
    return LAVA_PAL[v < 0.34 ? 0 : v < 0.44 ? 1 : v < 0.55 ? 2 : v < 0.64 ? 3 : v < 0.73 ? 4 : 5];
  }

  function renderLava(ctx, r, M, t) {
    var d = r.data.data, i, j, p = 0, v, c, a;
    for (j = 0; j < r.ch; j++) {
      for (i = 0; i < r.cw; i++, p += 4) {
        if (r.type === 0) {
          v = fbm(i * 0.9 + r.idx * 31.7, (j - t * r.speed) * 0.11);
          v = v * 0.8 + vnoise(i * 1.7 + r.idx * 7, (j - t * r.speed * 1.15) * 0.35) * 0.2;
          c = lavaColor(v); a = 235;
        } else if (r.type === 1) {
          v = fbm(i * 0.3 + t * 0.4 * r.speed + r.idx * 13.1, j * 0.6 + Math.sin(t * 0.25 + i * 0.05) * 0.6);
          v = v * 0.75 + vnoise(i * 0.6 + 40, j * 0.6 + t * 0.5) * 0.25;
          c = lavaColor(v); a = 225;
        } else {
          v = Math.sin(t * 1.05 + hash(i, j + 99) * 6.283 + i * 0.22 - j * 0.12) * 0.5 + 0.5;
          v = v * v;
          c = v > 0.5 ? LAVA_PAL[5] : LAVA_PAL[4];
          a = Math.round(v * 150);
        }
        d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; d[p + 3] = a;
      }
    }
    r.cctx.putImageData(r.data, 0, 0);
    var w = r.wctx;
    w.globalCompositeOperation = 'copy';
    w.imageSmoothingEnabled = false;
    w.drawImage(r.cells, 0, 0, r.cw * 6, r.ch * 6);
    w.globalCompositeOperation = 'destination-in';
    w.drawImage(r.mask, 0, 0);
    w.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(r.work, M.ox + r.x * M.k, M.oy + r.y * M.k, r.w * M.k, r.h * M.k);
  }

  // ---------- czasteczki ----------
  function birchState() {
    var motes = [];
    for (var i = 0; i < 18; i++) motes.push(newMote(true));
    return { leaves: [], nextLeaf: 1.5, motes: motes };
  }
  function newMote(anywhere) {
    return { x: rnd(0, IW), y: anywhere ? rnd(60, 520) : rnd(80, 520), vx: rnd(5, 13), ph: rnd(0, 6.28),
      s: rnd(3.5, 5.5), a: rnd(0.3, 0.65), life: rnd(8, 16), age: anywhere ? rnd(0, 8) : 0 };
  }
  var LEAF_COL = [[176, 196, 44], [138, 164, 34], [206, 214, 70], [226, 206, 62]];

  function updBirch(S, t, dt) {
    if (t > S.nextLeaf && S.leaves.length < 7) {
      S.leaves.push({ x: rnd(720, 1300), y: rnd(150, 285), vy: rnd(18, 30), ph: rnd(0, 6.28),
        c: LEAF_COL[(Math.random() * LEAF_COL.length) | 0], age: 0, ground: rnd(552, 566) });
      S.nextLeaf = t + rnd(0.9, 2.4);
    }
    for (var i = S.leaves.length - 1; i >= 0; i--) {
      var L = S.leaves[i];
      L.age += dt;
      if (L.y < L.ground) {
        L.y += L.vy * dt;
        L.x += (Math.sin(t * 1.7 + L.ph) * 16 + gustAt(L.x) * 70) * dt;
      } else {
        L.rest = (L.rest || 0) + dt;
        if (L.rest > 1.2) S.leaves.splice(i, 1);
      }
    }
    for (var j = 0; j < S.motes.length; j++) {
      var m = S.motes[j];
      m.age += dt;
      m.x += (m.vx + gustAt(m.x) * 40) * dt;
      m.y += Math.sin(t * 0.8 + m.ph) * 4 * dt;
      if (m.age > m.life || m.x > IW + 10) S.motes[j] = newMote(false);
    }
  }

  function drawBirchParticles(ctx, S, M, t) {
    var u = M.k;
    for (var i = 0; i < S.leaves.length; i++) {
      var L = S.leaves[i];
      var tw = Math.abs(Math.cos(t * 3.1 + L.ph));
      var w = L.y < L.ground ? Math.max(3, 9 * tw) : 9;
      var a = L.rest ? 1 - L.rest / 1.2 : Math.min(1, L.age * 3);
      ctx.fillStyle = 'rgba(' + L.c[0] + ',' + L.c[1] + ',' + L.c[2] + ',' + a.toFixed(3) + ')';
      ctx.fillRect(Math.round(M.ox + (L.x - w / 2) * u), Math.round(M.oy + L.y * u), Math.max(1, Math.round(w * u)), Math.max(1, Math.round(8 * u)));
    }
    ctx.globalCompositeOperation = 'lighter';
    for (var j = 0; j < S.motes.length; j++) {
      var m = S.motes[j];
      var fade = Math.min(1, m.age / 1.5, (m.life - m.age) / 1.5);
      var a2 = m.a * fade * (0.6 + 0.4 * Math.sin(t * 2.2 + m.ph));
      if (a2 <= 0) continue;
      ctx.fillStyle = 'rgba(255,240,190,' + a2.toFixed(3) + ')';
      var s = Math.max(1, Math.round(m.s * u));
      ctx.fillRect(Math.round(M.ox + m.x * u), Math.round(M.oy + m.y * u), s, s);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function netherState() {
    var drift = [];
    for (var i = 0; i < 12; i++) drift.push({ x: rnd(0, IW), y: rnd(30, 420), vx: rnd(-6, 6), vy: rnd(-7, -2), ph: rnd(0, 6.28), s: rnd(4, 7) });
    return { embers: [], drift: drift, smoke: [] };
  }

  function updNether(S, t, dt) {
    while (S.embers.length < 34) {
      var p = EMBER_PTS[(Math.random() * EMBER_PTS.length) | 0];
      S.embers.push({ x: p[0] + rnd(-6, 6), y: p[1] - 2, vy: -rnd(18, 46), ph: rnd(0, 6.28), w: rnd(6, 16),
        life: rnd(1.6, 4.2), age: -rnd(0, 3), s: rnd(5, 8) });
    }
    for (var i = S.embers.length - 1; i >= 0; i--) {
      var e = S.embers[i];
      e.age += dt;
      if (e.age < 0) continue;
      e.y += e.vy * dt;
      e.x += Math.sin(t * 2 + e.ph) * e.w * dt;
      if (e.age > e.life) S.embers.splice(i, 1);
    }
    for (var j = 0; j < S.drift.length; j++) {
      var d = S.drift[j];
      d.x += (d.vx + Math.sin(t * 0.5 + d.ph) * 4) * dt; d.y += d.vy * dt;
      if (d.y < -10) { d.y = rnd(380, 460); d.x = rnd(0, IW); }
      if (d.x < -10) d.x = IW + 5; if (d.x > IW + 10) d.x = -5;
    }
    for (var k = S.smoke.length - 1; k >= 0; k--) {
      var s = S.smoke[k];
      s.age += dt; s.y -= 14 * dt; s.x += s.vx * dt; s.r += 6 * dt;
      if (s.age > s.life) S.smoke.splice(k, 1);
    }
  }

  function drawNetherParticles(ctx, S, M, t) {
    var u = M.k;
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < S.embers.length; i++) {
      var e = S.embers[i];
      if (e.age < 0) continue;
      var q = e.age / e.life;
      var a = (q < 0.15 ? q / 0.15 : 1 - (q - 0.15) / 0.85) * 0.95;
      var g = Math.round(210 - 140 * q), b = Math.round(90 - 70 * q);
      ctx.fillStyle = 'rgba(255,' + g + ',' + b + ',' + a.toFixed(3) + ')';
      var sz = Math.max(1, Math.round(e.s * (1 - q * 0.5) * u));
      ctx.fillRect(Math.round(M.ox + e.x * u), Math.round(M.oy + e.y * u), sz, sz);
    }
    for (var j = 0; j < S.drift.length; j++) {
      var d = S.drift[j];
      var a2 = 0.22 + 0.18 * Math.sin(t * 1.3 + d.ph);
      ctx.fillStyle = 'rgba(255,110,50,' + a2.toFixed(3) + ')';
      var s2 = Math.max(1, Math.round(d.s * u));
      ctx.fillRect(Math.round(M.ox + d.x * u), Math.round(M.oy + d.y * u), s2, s2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  function drawHeatGlow(ctx, M, t) {
    var spots = [[480, 500, 230, 0.0], [1000, 400, 220, 1.7], [1070, 300, 150, 3.1], [470, 140, 150, 4.2], [1450, 480, 200, 2.4]];
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < spots.length; i++) {
      var s = spots[i];
      var a = 0.07 + 0.045 * Math.sin(t * 0.9 + s[3]) + 0.02 * Math.sin(t * 3.7 + s[3] * 2);
      var x = M.ox + s[0] * M.k, y = M.oy + s[1] * M.k, r = s[2] * M.k;
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,96,24,' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,96,24,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---------- latajacy stworek ----------
  function makeFlyer(cfg, img) {
    var n = img.width >= img.height * 2 && img.width % img.height === 0 ? img.width / img.height : 1;
    return { cfg: cfg, img: img, frames: n, fw: img.width / n, fh: img.height, on: false, next: 2.5 + Math.random() * 2, lastPuff: 0 };
  }

  function updFlyer(F, S, M, W, t, dt) {
    var c = F.cfg;
    var vx0 = -M.ox / M.k, vx1 = (W - M.ox) / M.k;
    var hw = (F.fw * c.height / F.fh) / 2 + 20;
    if (!F.on) {
      if (t < F.next) return;
      F.on = true;
      F.dir = Math.random() < 0.5 ? 1 : -1;
      F.x = F.dir > 0 ? vx0 - hw : vx1 + hw;
      F.y0 = rnd(c.band[0], c.band[1]);
      F.sp = rnd(c.speed[0], c.speed[1]);
      F.ph = rnd(0, 6.28);
    }
    F.x += F.dir * F.sp * dt;
    F.y = F.y0 + Math.sin(t * 1.9 + F.ph) * c.bob + Math.sin(t * 0.6 + F.ph) * c.bob * 1.3;
    if (c.jitter) F.y += Math.sin(t * 17) * c.jitter;
    if (c.trail === 'smoke' && S.smoke && t - F.lastPuff > 0.14) {
      F.lastPuff = t;
      S.smoke.push({ x: F.x + rnd(-10, 10), y: F.y + c.height * 0.25, vx: rnd(-5, 5), r: rnd(4, 7), age: 0, life: rnd(0.9, 1.6) });
    }
    if ((F.dir > 0 && F.x > vx1 + hw) || (F.dir < 0 && F.x < vx0 - hw)) {
      F.on = false;
      F.next = t + rnd(9, 17);
    }
  }

  function drawFlyer(ctx, F, S, M, t) {
    var c = F.cfg, u = M.k;
    if (S.smoke) {
      for (var i = 0; i < S.smoke.length; i++) {
        var s = S.smoke[i], q = s.age / s.life;
        ctx.fillStyle = 'rgba(60,40,40,' + (0.35 * (1 - q)).toFixed(3) + ')';
        var r = Math.max(1, Math.round(s.r * u));
        ctx.fillRect(Math.round(M.ox + s.x * u - r / 2), Math.round(M.oy + s.y * u - r / 2), r, r);
      }
    }
    if (!F.on) return;
    var h = c.height * u, w = F.fw * c.height / F.fh * u;
    var x = M.ox + F.x * u, y = M.oy + F.y * u;
    if (c.glow) {
      var ga = 0.22 + 0.06 * Math.sin(t * 9) + 0.04 * Math.sin(t * 23);
      var g = ctx.createRadialGradient(x, y, 0, x, y, h * 1.5);
      g.addColorStop(0, 'rgba(' + c.glow.join(',') + ',' + ga.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + c.glow.join(',') + ',0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(x - h * 1.5, y - h * 1.5, h * 3, h * 3);
      ctx.globalCompositeOperation = 'source-over';
    }
    var fr = F.frames > 1 ? Math.floor(t * 8) % F.frames : 0;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    if (c.flip && F.dir < 0) ctx.scale(-1, 1);
    ctx.drawImage(F.img, fr * F.fw, 0, F.fw, F.fh, Math.round(-w / 2), Math.round(-h / 2), Math.round(w), Math.round(h));
    ctx.restore();
  }

  // ---------- rysowanie sceny ----------
  function drawScene(L, name, t, dt) {
    var sc = SCENES[name], ctx = L.ctx, W = L.cv.width, H = L.cv.height;
    var k = Math.max(W / IW, H / IH);
    var M = { k: k, ox: (W - IW * k) / 2, oy: (H - IH * k) / 2 };
    var S = sc.state;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sc.stillImg, M.ox, M.oy, IW * k, IH * k);

    if (name === 'nether') {
      updNether(S, t, dt);
      if (sc.lavaRegions) for (var i = 0; i < sc.lavaRegions.length; i++) renderLava(ctx, sc.lavaRegions[i], M, t);
      drawHeatGlow(ctx, M, t);
    } else {
      updBirch(S, t, dt);
    }
    ctx.imageSmoothingEnabled = true;
    for (var j = 0; j < sc.sprites.length; j++) drawSprite(ctx, sc.atlasImg, sc.sprites[j], M, t);
    if (sc.flyer) { updFlyer(sc.flyer, S, M, W, t, dt); drawFlyer(ctx, sc.flyer, S, M, t); }
    else if (S.smoke) S.smoke.length = 0;
    if (name === 'nether') drawNetherParticles(ctx, S, M, t); else drawBirchParticles(ctx, S, M, t);
  }

  // ---------- podpiecie pod hero ----------
  var layers = [];
  function sceneOf(bg) {
    var c = bg.className || '';
    return /\bnether\b/.test(c) ? 'nether' : /\bbirch\b/.test(c) ? 'birch' : null;
  }

  function boot() {
    ['hero-bg-a', 'hero-bg-b'].forEach(function (id) {
      var bg = document.getElementById(id);
      if (!bg) return;
      var cv = document.createElement('canvas');
      cv.className = 'hero-amb';
      cv.setAttribute('aria-hidden', 'true');
      var st = cv.style;
      st.position = 'absolute'; st.left = '0'; st.top = '0'; st.width = '100%'; st.height = '100%';
      st.pointerEvents = 'none'; st.display = 'block';
      bg.appendChild(cv);
      layers.push({ bg: bg, cv: cv, ctx: cv.getContext('2d'), drawn: false });
    });
    if (!layers.length) return;
    Object.keys(SCENES).forEach(loadScene);
    requestAnimationFrame(loop);
  }

  var last = 0, prevT = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    // stoi, gdy gra dziala i launcher jest w tle (tryb cichy), gdy okno jest schowane albo ekran glowny nie jest widoczny
    if (document.hidden || document.body.classList.contains('quiet')) return;
    var hero = document.getElementById('hero');
    if (hero && hero.offsetParent === null) return;
    if (now - last < 1000 / FPS - 2) return;
    last = now;
    var t = now / 1000, dt = Math.min(0.1, prevT ? t - prevT : 0);
    prevT = t;
    updateGust(t);
    var dpr = window.devicePixelRatio || 1;
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i], name = sceneOf(L.bg);
      var vis = name && L.bg.style.opacity !== '0' && L.bg.clientWidth > 0;
      var sc = name && SCENES[name];
      if (!vis || !sc.ready) {
        if (L.drawn) { L.ctx.clearRect(0, 0, L.cv.width, L.cv.height); L.drawn = false; }
        continue;
      }
      var w = Math.round(L.bg.clientWidth * dpr), h = Math.round(L.bg.clientHeight * dpr);
      if (L.cv.width !== w || L.cv.height !== h) { L.cv.width = w; L.cv.height = h; }
      drawScene(L, name, t, dt);
      L.drawn = true;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
