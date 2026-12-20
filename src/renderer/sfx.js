/*
 * Creator Client - dzwieki launchera (od 0.15.31): klikniecia guzikow, ekran startowy, zmiana tla.
 * Prawdziwe dzwieki Minecrafta (klikniecie, kopanie blokow) launcher bierze z plikow gry, ktore gracz juz ma
 * na dysku (window.launcher.loadSounds). Gdy ich nie ma, dzwieki sa robione tutaj (WebAudio).
 */
(function () {
  'use strict';
  var ctx = null, out = null, buffers = {}, asked = false, on = true;

  function ac() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      out = ctx.createGain();
      out.gain.value = 0.55;
      out.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function load() {
    if (asked || !window.launcher || !window.launcher.loadSounds) return;
    asked = true;
    window.launcher.loadSounds().then(function (files) {
      Object.keys(files || {}).forEach(function (name) {
        try {
          var bin = atob(files[name]);
          var arr = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          var c = ac();
          if (c) c.decodeAudioData(arr.buffer).then(function (b) { buffers[name] = b; }, function () {});
        } catch (e) { /* a broken file is skipped */ }
      });
    }, function () {});
  }

  function play(name, vol, rate) {
    var c = ac(), b = buffers[name];
    if (!c || !b) return false;
    var src = c.createBufferSource();
    var g = c.createGain();
    src.buffer = b;
    src.playbackRate.value = rate || 1;
    g.gain.value = vol;
    src.connect(g);
    g.connect(out);
    src.start();
    return true;
  }

  function noise(c, secs) {
    var b = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * secs)), c.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    var s = c.createBufferSource();
    s.buffer = b;
    return s;
  }

  function env(c, g, peak, attack, release) {
    var t = c.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + release);
  }

  // a short round "pop"
  function synthPop(vol) {
    var c = ac();
    if (!c) return;
    var o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
    o.type = 'sine';
    o.frequency.setValueAtTime(950, t);
    o.frequency.exponentialRampToValueAtTime(240, t + 0.08);
    o.connect(g);
    g.connect(out);
    env(c, g, vol, 0.004, 0.08);
    o.start(t);
    o.stop(t + 0.12);
  }

  // a dull knock, like a block landing
  function synthThud(vol, pitch) {
    var c = ac();
    if (!c) return;
    var n = noise(c, 0.14), f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass';
    f.frequency.value = 700 * pitch;
    n.connect(f);
    f.connect(g);
    g.connect(out);
    env(c, g, vol, 0.003, 0.12);
    n.start();
  }

  // air rushing past (background change)
  function synthWhoosh(vol) {
    var c = ac();
    if (!c) return;
    var n = noise(c, 0.7), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    f.type = 'bandpass';
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(350, t);
    f.frequency.exponentialRampToValueAtTime(2600, t + 0.45);
    n.connect(f);
    f.connect(g);
    g.connect(out);
    env(c, g, vol, 0.12, 0.5);
    n.start();
  }

  // rising digital blips ("nanotechnologia")
  function synthShimmer(vol) {
    var c = ac();
    if (!c) return;
    [660, 880, 1175, 1568].forEach(function (hz, i) {
      var o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.06;
      o.type = 'square';
      o.frequency.setValueAtTime(hz, t);
      o.connect(g);
      g.connect(out);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      o.start(t);
      o.stop(t + 0.12);
    });
  }

  var BLOCKS = ['stone1', 'stone2', 'stone3', 'stone4', 'grass1', 'grass2', 'wood1', 'wood2'];
  window.SFX = {
    setEnabled: function (v) { on = v !== false; },
    enabled: function () { return on; },
    load: load,
    click: function () {
      if (!on) return;
      if (!play('click', 0.3, 1)) synthPop(0.22);
    },
    pop: function () {
      if (!on) return;
      if (!play('pop', 0.35, 1 + Math.random() * 0.3)) synthPop(0.25);
    },
    block: function () {
      if (!on) return;
      var name = BLOCKS[Math.floor(Math.random() * BLOCKS.length)];
      if (!play(name, 0.32, 0.8 + Math.random() * 0.35)) synthThud(0.3, 0.8 + Math.random() * 0.5);
    },
    whoosh: function () {
      if (!on) return;
      synthWhoosh(0.22);
    },
    shimmer: function () {
      if (!on) return;
      synthShimmer(0.06);
      play('portal', 0.12, 1.6);
    },
  };
  load();
})();
