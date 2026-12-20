/*
 * Creator Client - ekran startowy (od 0.15.7).
 *
 * Po uruchomieniu caly ekran jest jasnoniebieski, ulozony z kafelkow, ktore lekko migocza ("nanotechnologia").
 * Na srodku tylko maly bialy napis: "Kliknij w ekran, aby przejsc do klienta" (lekko sie unosi). Klikniecie (albo Enter / spacja) otwiera launcher:
 * kafelki od miejsca klikniecia po kolei rosna, obracaja sie i znikaja - tak samo jak przy zmianie tla.
 */
(function () {
  'use strict';

  var root = document.getElementById('boot');
  if (!root) return;
  var cv = document.getElementById('boot-cv');
  var g = cv.getContext('2d');
  var T = 40; // kafelek (px)
  var BASE = [94, 196, 242]; // jasnoniebieski
  var W = 0, H = 0, DPR = 1, cols = 0, rows = 0;
  var fontOk = false, ready = false, opening = false, wantOpen = null;
  var t0 = performance.now(), shownAt = 0;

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

  // one frame of the waiting screen
  function drawIdle(ctx, now) {
    var t = (now - t0) / 1000;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.imageSmoothingEnabled = false;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var r = hash(x, y);
        // a slow light wave going across + single tiles lighting up now and then
        var wave = Math.sin((x * 0.35 + y * 0.22) - t * 1.6) * 0.5 + 0.5;
        var blink = Math.max(0, Math.sin(t * (0.7 + r * 1.3) + r * 40) - 0.92) * 9;
        var k = 0.95 + r * 0.06 + wave * 0.05 + blink * 0.18;
        ctx.fillStyle = rgb(BASE, k);
        ctx.fillRect(x * T, y * T, T, T);
        // pixel bevel on every tile
        ctx.fillStyle = 'rgba(255,255,255,' + (0.13 + blink * 0.25) + ')';
        ctx.fillRect(x * T, y * T, T, 3);
        ctx.fillRect(x * T, y * T, 3, T);
        ctx.fillStyle = 'rgba(0,40,80,0.10)';
        ctx.fillRect(x * T, y * T + T - 3, T, 3);
        ctx.fillRect(x * T + T - 3, y * T, 3, T);
      }
    }
    // only a small white line in the middle, gently floating
    if (fontOk) {
      var cx = W / 2, cy = H / 2 + Math.sin(t * 1.6) * 8;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '38px CreatorPixel';
      var a = ready ? 0.75 + 0.25 * Math.sin((now - shownAt) / 420) : 0.8;
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = 'rgba(0,50,90,0.35)';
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

  // the opening: tiles fly away starting where you clicked
  function open(px, py) {
    if (opening) return;
    opening = true;
    root.classList.add('opening');
    var snap = document.createElement('canvas');
    snap.width = cv.width;
    snap.height = cv.height;
    snap.getContext('2d').drawImage(cv, 0, 0);
    var tiles = [], maxD = 0;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var d = Math.hypot(x * T + T / 2 - px, y * T + T / 2 - py);
        maxD = Math.max(maxD, d);
        tiles.push({ x: x * T, y: y * T, d: d, j: Math.random() * 90, spin: (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.6) });
      }
    }
    var SPREAD = 900, DUR = 420, start = performance.now();
    function frame(now) {
      var el = now - start, done = true;
      g.setTransform(DPR, 0, 0, DPR, 0, 0);
      g.clearRect(0, 0, W, H);
      for (var i = 0; i < tiles.length; i++) {
        var tl = tiles[i];
        var k = (el - (tl.d / maxD) * SPREAD - tl.j) / DUR;
        if (k >= 1) continue;
        done = false;
        k = Math.max(0, k);
        var s = k < 0.3 ? 1 + k / 0.3 * 0.18 : 1.18 * (1 - (k - 0.3) / 0.7);
        var rot = k * tl.spin;
        g.save();
        g.globalAlpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
        g.translate(tl.x + T / 2, tl.y + T / 2);
        g.rotate(rot);
        g.scale(s, s);
        g.drawImage(snap, tl.x * DPR, tl.y * DPR, T * DPR, T * DPR, -T / 2, -T / 2, T, T);
        if (k > 0) {
          // the flash on a tile as it lifts off
          var f = k < 0.35 ? k / 0.35 : 1 - (k - 0.35) / 0.65;
          g.fillStyle = 'rgba(200,240,255,' + f * 0.55 + ')';
          g.fillRect(-T / 2, -T / 2, T, T);
          g.fillStyle = 'rgba(255,255,255,' + f * 0.6 + ')';
          g.fillRect(-T / 2, -T / 2, T, 4);
          g.fillRect(-T / 2, -T / 2, 4, T);
          g.fillStyle = 'rgba(0,30,60,' + f * 0.35 + ')';
          g.fillRect(-T / 2, T / 2 - 4, T, 4);
          g.fillRect(T / 2 - 4, -T / 2, 4, T);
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
