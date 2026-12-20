/*
 * Creator Client - ekran startowy (od 0.15.7, bloki od 0.15.31).
 *
 * Po uruchomieniu caly ekran jest ulozony z kafelkow z teksturami blokow (img/boot-blocks.jpg), ktore lekko migocza
 * ("nanotechnologia"). Na srodku tylko maly bialy napis: "Kliknij w ekran, aby przejsc do klienta" (lekko sie unosi).
 * Klikniecie (albo Enter / spacja) otwiera launcher: bloki od miejsca klikniecia po kolei podskakuja i spadaja w dol,
 * z dzwiekami (window.SFX).
 */
(function () {
  'use strict';

  var root = document.getElementById('boot');
  if (!root) return;
  var cv = document.getElementById('boot-cv');
  var g = cv.getContext('2d');
  var T = 48; // kafelek (px)
  var BASE = [94, 196, 242]; // jasnoniebieski, dopoki obrazek blokow sie nie wczyta
  var W = 0, H = 0, DPR = 1, cols = 0, rows = 0;
  var fontOk = false, ready = false, opening = false, wantOpen = null;
  var t0 = performance.now(), shownAt = 0;
  var atlas = new Image(), atlasOk = false;
  atlas.onload = function () { atlasOk = true; };
  atlas.src = 'img/boot-blocks.jpg';
  var ATLAS_N = 8, CELL = 64; // 8 x 8 blokow po 64 px

  function hash(x, y) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function size() {
    DPR = window.devicePixelRatio || 1;
    W = root.clientWidth;
    H = root.clientHeight;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    cols = Math.ceil(W / T);
    rows = Math.ceil(H / T);
  }

  function rgb(c, k) {
    return 'rgb(' + Math.round(Math.min(255, c[0] * k)) + ',' + Math.round(Math.min(255, c[1] * k)) + ',' + Math.round(Math.min(255, c[2] * k)) + ')';
  }

  // one tile: a block texture (or the blue tile while the picture loads), with a pixel bevel and the shimmer on top
  function tile(ctx, x, y, light) {
    var px = x * T, py = y * T;
    if (atlasOk) {
      var i = Math.floor(hash(x + 17, y + 5) * ATLAS_N * ATLAS_N);
      ctx.drawImage(atlas, (i % ATLAS_N) * CELL, Math.floor(i / ATLAS_N) * CELL, CELL, CELL, px, py, T, T);
    } else {
      ctx.fillStyle = rgb(BASE, 0.95 + hash(x, y) * 0.06);
      ctx.fillRect(px, py, T, T);
    }
    if (light > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + light + ')';
      ctx.fillRect(px, py, T, T);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(px, py, T, 3);
    ctx.fillRect(px, py, 3, T);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(px, py + T - 3, T, 3);
    ctx.fillRect(px + T - 3, py, 3, T);
  }

  // one frame of the waiting screen
  function drawIdle(ctx, now) {
    var t = (now - t0) / 1000;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.imageSmoothingEnabled = false;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var r = hash(x, y);
        // a slow light wave going across + single blocks lighting up now and then
        var wave = Math.sin((x * 0.35 + y * 0.22) - t * 1.6) * 0.5 + 0.5;
        var blink = Math.max(0, Math.sin(t * (0.7 + r * 1.3) + r * 40) - 0.92) * 9;
        tile(ctx, x, y, wave * 0.05 + blink * 0.22);
      }
    }
    // a soft shade so the line in the middle is easy to read
    if (atlasOk) {
      var shade = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.7);
      shade.addColorStop(0, 'rgba(10,12,18,0.55)');
      shade.addColorStop(1, 'rgba(10,12,18,0.25)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, W, H);
    }
    // only a small white line in the middle, gently floating
    if (fontOk) {
      var cx = W / 2, cy = H / 2 + Math.sin(t * 1.6) * 8;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '38px CreatorPixel';
      var a = ready ? 0.75 + 0.25 * Math.sin((now - shownAt) / 420) : 0.8;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      var dots = '...'.slice(0, 1 + (Math.floor(t * 3) % 3));
      var line = ready ? 'Kliknij w ekran, aby przejsc do klienta' : 'Ladowanie' + dots;
      ctx.fillText(line, cx + 4, cy + 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(line, cx, cy);
      ctx.globalAlpha = 1;
    }
  }

  function loop(now) {
    if (opening) return;
    drawIdle(g, now);
    requestAnimationFrame(loop);
  }

  // the opening: starting where you clicked, the blocks hop up and fall down out of the screen
  function open(px, py) {
    if (opening) return;
    opening = true;
    root.classList.add('opening');
    var sfx = window.SFX;
    if (sfx) sfx.shimmer();
    var snap = document.createElement('canvas');
    snap.width = cv.width;
    snap.height = cv.height;
    snap.getContext('2d').drawImage(cv, 0, 0);
    var tiles = [], maxD = 1;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var d = Math.hypot(x * T + T / 2 - px, y * T + T / 2 - py);
        maxD = Math.max(maxD, d);
        tiles.push({
          x: x * T, y: y * T, d: d, j: Math.random() * 120,
          vx: (Math.random() - 0.5) * 0.14, up: 0.25 + Math.random() * 0.25,
          spin: (Math.random() < 0.5 ? -1 : 1) * (0.0015 + Math.random() * 0.003),
        });
      }
    }
    var SPREAD = 750, G = 0.0042, start = performance.now();
    // the knocks of falling blocks, spread over the wave
    if (sfx) for (var s = 0; s < 9; s++) setTimeout(sfx.block, 60 + s * (SPREAD / 9) + Math.random() * 40);
    function frame(now) {
      var el = now - start, done = true;
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
      g.clearRect(0, 0, W, H);
      g.imageSmoothingEnabled = false;
      for (var i = 0; i < tiles.length; i++) {
        var tl = tiles[i];
        var t = el - (tl.d / maxD) * SPREAD - tl.j; // ms since this block let go
        var dy = t > 0 ? -tl.up * t + 0.5 * G * t * t : 0;
        if (tl.y + dy > H + T * 2) continue;
        done = false;
        g.save();
        g.translate(tl.x + T / 2 + (t > 0 ? tl.vx * t : 0), tl.y + T / 2 + dy);
        if (t > 0) g.rotate(tl.spin * t);
        g.drawImage(snap, tl.x * DPR, tl.y * DPR, T * DPR, T * DPR, -T / 2, -T / 2, T, T);
        if (t > 0 && t < 220) {
          // a flash as the block lets go
          var f = t < 70 ? t / 70 : 1 - (t - 70) / 150;
          g.fillStyle = 'rgba(255,255,255,' + f * 0.45 + ')';
          g.fillRect(-T / 2, -T / 2, T, T);
        }
        g.restore();
      }
      if (done) {
        root.remove();
        return;
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function request(e) {
    var r = root.getBoundingClientRect();
    var px = e && e.clientX != null ? (e.clientX - r.left) * (W / r.width) : W / 2;
    var py = e && e.clientY != null ? (e.clientY - r.top) * (H / r.height) : H / 2;
    if (ready) open(px, py);
    else wantOpen = [px, py]; // clicked while loading: open as soon as it is ready
  }
  root.addEventListener('click', request);
  window.addEventListener('keydown', function (e) {
    if (!opening && root.isConnected && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      request(null);
    }
  });
  window.addEventListener('resize', function () {
    if (!opening) size();
  });

  size();
  if (document.fonts && document.fonts.load) {
    document.fonts.load('38px CreatorPixel').then(function () { fontOk = true; }, function () { fontOk = true; });
  } else {
    fontOk = true;
  }
  // ready: the page has loaded (skin, backgrounds) and the screen has been shown for a moment
  function markReady() {
    setTimeout(function () {
      ready = true;
      shownAt = performance.now();
      if (wantOpen) open(wantOpen[0], wantOpen[1]);
    }, Math.max(0, 1100 - (performance.now() - t0)));
  }
  if (document.readyState === 'complete') markReady();
  else window.addEventListener('load', markReady);
  requestAnimationFrame(loop);
})();
