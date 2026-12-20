/*
 * Creator Client - piesek (zwierzak).
 * Wlasny klockowy model psa + animacje: siedzi, biega, lezy.
 *
 * (Ten sam piesek co w modzie do gry.) Uzycie:
 *   var dog = createDog(THREE);
 *   scene.add(dog.object);
 *   dog.setAnim('sit' | 'run' | 'lie');
 *   w petli: dog.update(dt);              // dt w sekundach
 *   dog.speed  -> 0..1, jak szybko przesuwa sie podloze (bieg)
 *   dog.texture -> canvas 128x64 z tekstura (mozna zapisac jako PNG)
 *
 * Jednostki: 1 = 1 piksel tekstury (1/16 bloku). Pies patrzy w strone +z, stoi na y = 0.
 */



  var AW = 128, AH = 64;

  // ---------- kolory ----------
  var PAL = {
    fur: ['#d6a057', '#cc9550', '#e0ad66', '#c58b47', '#d9a55e', '#d29b54'],
    cream: ['#f3e5c8', '#ead8b5', '#f8eedb', '#e8d4b0'],
    ear: ['#8c5729', '#7d4c22', '#996231', '#86532a'],
    pad: ['#b98a78', '#ad7d6c']
  };
  function hash(x, y, s) {
    var h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  // ---------- tekstura ----------
  // Uklad jak w modelach Minecrafta (box UV): gora/dol nad przodem i bokami.
  function faceRects(u, v, w, h, d) {
    return {
      py: [u + d, v, w, d], ny: [u + d + w, v, w, d],
      px: [u, v + d, d, h], pz: [u + d, v + d, w, h],
      nx: [u + d + w, v + d, d, h], nz: [u + 2 * d + w, v + d, w, h]
    };
  }

  // punkt na scianie (srodek tekseli i, j) w ukladzie pudelka
  function texelPoint(face, i, j, W, H, D, tw, th, td) {
    var sx = W / tw, sy = H / th, sz = D / td;
    switch (face) {
      case 'pz': return [-W / 2 + (i + 0.5) * sx, H / 2 - (j + 0.5) * sy, D / 2];
      case 'nz': return [W / 2 - (i + 0.5) * sx, H / 2 - (j + 0.5) * sy, -D / 2];
      case 'px': return [W / 2, H / 2 - (j + 0.5) * sy, D / 2 - (i + 0.5) * sz];
      case 'nx': return [-W / 2, H / 2 - (j + 0.5) * sy, -D / 2 + (i + 0.5) * sz];
      case 'py': return [-W / 2 + (i + 0.5) * sx, H / 2, -D / 2 + (j + 0.5) * sz];
      default:   return [-W / 2 + (i + 0.5) * sx, -H / 2, D / 2 - (j + 0.5) * sz];
    }
  }

  var PAINT = {
    body: function (f, x, y, z) {
      if (f === 'ny') return 'cream';
      if (f === 'pz') return 'cream';
      if (y < -2.4) return 'cream';
      if (z > 3.6 && y < 0.6 && f !== 'py') return 'cream';
      return 'fur';
    },
    head: function (f, x, y, z) {
      if (f === 'ny') return 'cream';
      if (f === 'pz') return (Math.abs(x) < 1.01 && y > 0.4) || y < 0.6 ? 'cream' : 'fur';
      if (f === 'py') return Math.abs(x) < 1.01 && z > 2.5 ? 'cream' : 'fur';
      if ((f === 'px' || f === 'nx') && y < 0.2 && z > 2) return 'cream';
      return 'fur';
    },
    muzzle: function () { return 'cream'; },
    leg: function (f, x, y, z) {
      if (f === 'ny') return Math.abs(x) < 0.6 && Math.abs(z) < 0.6 ? 'pad' : 'cream';
      return y < -1.9 ? 'cream' : 'fur';
    },
    tail: function (f, x, y, z) { return z < -1.9 || f === 'nz' ? 'cream' : 'fur'; },
    ear: function () { return 'ear'; }
  };

  function makeAtlas() {
    var cv = document.createElement('canvas');
    cv.width = AW; cv.height = AH;
    return cv;
  }

  function paintBox(ctx, kind, rects, W, H, D, tw, th, td, seed) {
    Object.keys(rects).forEach(function (f, fi) {
      var r = rects[f];
      for (var j = 0; j < r[3]; j++) {
        for (var i = 0; i < r[2]; i++) {
          var p = texelPoint(f, i, j, W, H, D, tw, th, td);
          var pal = PAL[PAINT[kind](f, p[0], p[1], p[2])];
          ctx.fillStyle = pal[Math.floor(hash(r[0] + i, r[1] + j, seed + fi) * pal.length)];
          ctx.fillRect(r[0] + i, r[1] + j, 1, 1);
        }
      }
      // delikatny cien na dolnym rzedzie bokow
      if (f === 'px' || f === 'nx' || f === 'pz' || f === 'nz') {
        ctx.fillStyle = 'rgba(60,30,10,0.10)';
        ctx.fillRect(r[0], r[1] + r[3] - 1, r[2], 1);
      }
    });
  }

  function mapUV(geo, rects) {
    var uv = geo.attributes.uv;
    ['px', 'nx', 'py', 'ny', 'pz', 'nz'].forEach(function (f, fi) {
      var r = rects[f];
      for (var k = 0; k < 4; k++) {
        var idx = fi * 4 + k, a = uv.getX(idx), b = uv.getY(idx);
        uv.setXY(idx, (r[0] + a * r[2]) / AW, 1 - (r[1] + (1 - b) * r[3]) / AH);
      }
    });
    uv.needsUpdate = true;
  }

  // ---------- budowa modelu ----------
  function create(THREE) {
    var atlas = makeAtlas(), actx = atlas.getContext('2d');
    var tex = new THREE.CanvasTexture(atlas);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    var skin = new THREE.MeshLambertMaterial({ map: tex });
    function solid(hex) { return new THREE.MeshLambertMaterial({ color: hex }); }

    // miejsca w atlasie: [u, v] dla kazdego rodzaju
    var SLOTS = {
      body: [0, 0, 7, 7, 12], head: [38, 0, 8, 7, 7], muzzle: [68, 0, 4, 3, 3],
      leg: [82, 0, 3, 7, 3], tail: [96, 0, 2, 2, 7], ear: [0, 20, 1, 5, 4]
    };
    var rectsOf = {};
    Object.keys(SLOTS).forEach(function (k, n) {
      var s = SLOTS[k];
      rectsOf[k] = faceRects(s[0], s[1], s[2], s[3], s[4]);
      paintBox(actx, k, rectsOf[k], s[2], s[3], s[4], s[2], s[3], s[4], 11 + n * 7);
    });
    tex.needsUpdate = true;

    function texBox(kind, W, H, D) {
      var g = new THREE.BoxGeometry(W, H, D);
      mapUV(g, rectsOf[kind]);
      return new THREE.Mesh(g, skin);
    }
    function colBox(W, H, D, hex) { return new THREE.Mesh(new THREE.BoxGeometry(W, H, D), solid(hex)); }
    function at(o, x, y, z) { o.position.set(x, y, z); return o; }
    function group(parent, x, y, z) { var g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

    var root = new THREE.Group();
    var body = group(root, 0, 9.5, 0);
    var bodyMesh = texBox('body', 7, 7, 12);
    body.add(bodyMesh);

    // obroza + medalik
    body.add(at(colBox(7.6, 2.6, 1.4, 0x3e9e44), 0, 2.1, 5.45));
    body.add(at(colBox(7.7, 0.5, 1.5, 0x2c7a33), 0, 1.0, 5.45));
    var tag = at(colBox(1.6, 1.8, 0.4, 0xffcf3f), 0, 0.0, 6.35);
    body.add(tag);

    var legs = {};
    [['fl', 2, 4], ['fr', -2, 4], ['bl', 2, -4], ['br', -2, -4]].forEach(function (L) {
      var g = group(body, L[1], -2.5, L[2]);
      g.add(at(texBox('leg', 3, 7, 3), 0, -3.5, 0));
      g.userData.base = [L[1], -2.5, L[2]];
      legs[L[0]] = g;
    });

    var tail = group(body, 0, 2.4, -5.6);
    tail.add(at(texBox('tail', 2, 2, 7), 0, 0, -3.5));

    var head = group(body, 0, 2.5, 5.5);
    head.add(at(texBox('head', 8, 7, 7), 0, 2, 2.5));
    head.add(at(texBox('muzzle', 4, 3, 3), 0, 0.5, 7.5));
    head.add(at(colBox(2, 1.2, 1, 0x2a1c16), 0, 1.5, 9.1));
    var tongue = group(head, 0, -0.9, 8.4);
    tongue.add(at(colBox(1.8, 0.5, 1.6, 0xe0717a), 0, -0.25, 0));
    tongue.add(at(colBox(1.8, 1.4, 0.5, 0xe0717a), 0, -0.9, 0.55));

    var eyes = [];
    [2.1, -2.1].forEach(function (x) {
      var e = group(head, x, 3.1, 6.05);
      e.add(at(colBox(1.4, 1.6, 0.3, 0x2b1b12), 0, 0, 0));
      e.add(at(colBox(0.5, 0.5, 0.1, 0xffffff), x > 0 ? -0.35 : 0.35, 0.4, 0.2));
      eyes.push(e);
    });

    var ears = {};
    [['l', 4.1], ['r', -4.1]].forEach(function (E) {
      var g = group(head, E[1], 5.2, 2.6);
      g.add(at(texBox('ear', 1.2, 5, 4), 0, -2.4, 0));
      ears[E[0]] = g;
    });

    // ---------- pozy ----------
    function pulse(t, period, dur, off) {
      var u = ((t + (off || 0)) % period) / dur;
      if (u < 0 || u > 1) return 0;
      return Math.sin(u * Math.PI);
    }
    function blink(t, period, off) { return pulse(t, period, 0.16, off) > 0 ? 0.08 : 1; }

    var POSES = {
      sit: function (t) {
        var wag = 0.38 + 0.14 * Math.sin(t * 0.7);
        var tilt = pulse(t, 6.5, 1.7, 2);
        return {
          y: 6.75, bx: -0.6, bz: 0, breath: 1 + 0.016 * Math.sin(t * 2.6),
          hx: 0.5 + 0.03 * Math.sin(t * 2.6), hy: 0.25 * pulse(t, 9, 2.4, 6), hz: 0.22 * tilt,
          elx: 0.05 + 0.15 * tilt, elz: 0.14 + 0.06 * pulse(t, 4.3, 0.35, 1), erx: 0.05, erz: -0.14 - 0.05 * tilt,
          fl: 0.6, fr: 0.6, bl: -0.97, br: -0.97, blx: 0.7, brx: -0.7, blz: 0.6, brz: 0.6,
          tx: -0.12, ty: wag * Math.sin(t * 9),
          tongue: 1, pant: Math.sin(t * 8), eyes: blink(t, 3.8, 0), speed: 0
        };
      },
      run: function (t) {
        var T = 0.44, p = t / T * Math.PI * 2;
        var s = Math.sin(p);
        return {
          y: 9.7 + 0.9 * Math.max(0, Math.sin(p + 0.4)), bx: 0.09 * Math.sin(p + 1.4), bz: 0.03 * Math.sin(p),
          breath: 1,
          hx: -0.12 * Math.sin(p + 1.4) + 0.05, hy: 0, hz: 0.03 * Math.sin(p),
          elx: 0.85 + 0.25 * Math.sin(p * 2), elz: 0.3, erx: 0.85 + 0.25 * Math.sin(p * 2 + 0.6), erz: -0.3,
          fl: 0.95 * s, fr: 0.95 * Math.sin(p + 0.55),
          bl: -0.95 * s, br: -0.95 * Math.sin(p + 0.55),
          blx: 0, brx: 0, blz: 0, brz: 0,
          tx: -0.28 + 0.12 * Math.sin(p * 2), ty: 0.22 * Math.sin(p),
          tongue: 1, pant: Math.sin(p * 2), eyes: blink(t, 4.4, 1), speed: 1
        };
      },
      lie: function (t) {
        var look = pulse(t, 8, 2.6, 3);
        var thump = pulse(t, 5.5, 1.2, 1);
        var b = Math.sin(t * 1.7);
        return {
          y: 3.95 + 0.06 * b, bx: 0, bz: 0, breath: 1 + 0.022 * b,
          hx: 0.36 - 0.32 * look + 0.02 * b, hy: 0.2 * look, hz: 0,
          elx: 0.25 + 0.2 * pulse(t, 3.7, 0.3, 0.5), elz: 0.32, erx: 0.25, erz: -0.32,
          fl: -1.57, fr: -1.57, bl: -1.47, br: -1.47, blx: 1.0, brx: -1.0, blz: 0.4, brz: 0.4,
          tx: -0.04, ty: 0.75 + 0.3 * thump * Math.sin(t * 11),
          tongue: 0, pant: 0, eyes: look > 0.05 ? blink(t, 2.9, 0) : 0.45 * blink(t, 4.1, 0), speed: 0
        };
      }
    };

    var KEYS = Object.keys(POSES.sit(0));
    function mix(a, b, k) {
      var o = {};
      for (var i = 0; i < KEYS.length; i++) o[KEYS[i]] = a[KEYS[i]] + (b[KEYS[i]] - a[KEYS[i]]) * k;
      return o;
    }
    function apply(P) {
      body.position.y = P.y;
      body.rotation.set(P.bx, 0, P.bz);
      bodyMesh.scale.set(1 + (P.breath - 1) * 0.6, P.breath, 1);
      head.rotation.set(P.hx, P.hy, P.hz);
      ears.l.rotation.set(P.elx, 0, P.elz);
      ears.r.rotation.set(P.erx, 0, P.erz);
      legs.fl.rotation.x = P.fl; legs.fr.rotation.x = P.fr;
      legs.bl.rotation.x = P.bl; legs.br.rotation.x = P.br;
      var bl = legs.bl.userData.base, br = legs.br.userData.base;
      legs.bl.position.set(bl[0] + P.blx, bl[1], bl[2] + P.blz);
      legs.br.position.set(br[0] + P.brx, br[1], br[2] + P.brz);
      tail.rotation.set(P.tx, P.ty, 0);
      var tg = Math.max(0.001, P.tongue);
      tongue.scale.set(tg, tg * (1 + 0.12 * P.pant), tg);
      tongue.visible = P.tongue > 0.02;
      for (var i = 0; i < eyes.length; i++) eyes[i].scale.y = Math.max(0.06, P.eyes);
      tag.rotation.x = -P.bx * 0.8 + 0.12 * Math.sin(P.pant * 1.3);
    }

    var api = {
      object: root,
      texture: atlas,
      anim: 'sit',
      speed: 0,
      setAnim: function (name) {
        if (!POSES[name] || name === api.anim) return;
        from = api.anim; api.anim = name; blendT = 0;
      },
      update: function (dt) {
        t += dt;
        blendT = Math.min(BLEND, blendT + dt);
        var k = blendT / BLEND; k = k * k * (3 - 2 * k);
        var P = k >= 1 ? POSES[api.anim](t) : mix(POSES[from](t), POSES[api.anim](t), k);
        api.speed = P.speed;
        apply(P);
      }
    };
    var t = 0, from = 'sit', blendT = 1, BLEND = 0.55;
    api.update(0);
    return api;
  }


export { create as createDog };
