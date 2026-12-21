// The Glitch statrack in the Wardrobe's 3D preview, with the effects of the first design (not only painted into the skin):
// - two see-through copies of you, magenta and cyan, a little behind and to the sides, like a split picture;
// - body parts that snap out of place for a moment during a glitch;
// - the face shows a sharp blue screen or the warning sign (32x32, torn now and then);
// - at the top stages you blink out for a frame, and thin scanlines run over the picture.
// The skin itself is glitched by glitchPixels (rows, dead pixels); this file adds the rest.
import { AdditiveBlending, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, CanvasTexture, NearestFilter, Vector3, Color, DoubleSide } from 'three';
import warnUrl from './img/fx/glitch-warn.png';

const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const PARTS = ['head', 'body', 'rightArm', 'leftArm', 'rightLeg', 'leftLeg'];

// the two face pictures at 32x32: the blue screen with a sad face, and the warning sign
function bsod(g) {
  g.fillStyle = '#0a4fd6';
  g.fillRect(0, 0, 32, 32);
  g.fillStyle = '#fff';
  g.fillRect(6, 8, 3, 3);
  g.fillRect(6, 17, 3, 3);
  g.fillRect(16, 6, 2, 2);
  g.fillRect(14, 8, 2, 4);
  g.fillRect(13, 12, 2, 6);
  g.fillRect(14, 18, 2, 4);
  g.fillRect(16, 22, 2, 2);
  g.fillRect(6, 26, 18, 1);
  g.fillRect(6, 28, 12, 1);
}

/** Burst state at time t for this progress (the same timing as glitchPixels and the game's shader). */
export function glitchBurst(progress, t, force = false) {
  const slot = Math.floor(t * 1.25);
  let burst = hash(slot) < 0.14 + 0.3 * progress ? 0.55 + 0.45 * hash(slot + 0.5) : 0;
  if (force) burst = Math.max(burst, 0.35 + 0.55 * progress);
  const level = Math.max(0, (progress - 0.55) / 0.45) * 0.3;
  return { burst, level, g: Math.min(1, burst * (0.5 + 0.5 * progress) + level) };
}

export function createGlitchFx(viewer, host) {
  const player = viewer.playerObject;
  const parent = player.parent;
  const skin = player.skin;
  const base = Object.fromEntries(PARTS.map((k) => [k, skin[k].position.clone()]));
  let ghosts = [];
  let built = '';

  // a copy of the model, tinted, see-through, drawn before the real one. The model's own classes cannot be copied,
  // so the copy is a group of meshes that share the model's shapes and follow its parts every frame.
  function makeGhost(tint) {
    const g = new Group();
    g.userData.pairs = [];
    player.traverse((o) => {
      if (!o.isMesh || o === face) return;
      const m = o.material;
      // a bright magenta / cyan shape added to the picture (light, like a split image), not a dark copy
      const mesh = new Mesh(o.geometry, new MeshBasicMaterial({
        color: new Color(...tint),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: AdditiveBlending,
        side: m.side,
      }));
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = -1;
      g.add(mesh);
      g.userData.pairs.push([o, mesh]);
    });
    parent.add(g);
    return g;
  }
  function freeGhosts() {
    for (const g of ghosts) {
      for (const [, mesh] of g.userData.pairs) mesh.material.dispose();
      parent.remove(g);
    }
    ghosts = [];
  }
  // the outer layer is rebuilt now and then (its blocks change colour): the copies follow it
  function rebuild() {
    const key = PARTS.map((k) => skin[k].children.map((c) => c.uuid).join(',')).join('|');
    if (key === built && ghosts.length) return;
    built = key;
    freeGhosts();
    ghosts = [makeGhost([1.0, 0.15, 0.8]), makeGhost([0.1, 0.9, 1.0])];
  }

  // the face picture: a small plane just in front of the face
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 32;
  faceCanvas.height = 32;
  const fg = faceCanvas.getContext('2d');
  fg.imageSmoothingEnabled = false;
  const pics = { bsod: document.createElement('canvas'), warn: document.createElement('canvas') };
  for (const c of Object.values(pics)) {
    c.width = 32;
    c.height = 32;
  }
  bsod(pics.bsod.getContext('2d'));
  const warn = new Image();
  warn.onload = () => pics.warn.getContext('2d').drawImage(warn, 2, 3);
  warn.src = warnUrl;
  const faceTex = new CanvasTexture(faceCanvas);
  faceTex.magFilter = faceTex.minFilter = NearestFilter;
  faceTex.generateMipmaps = false;
  const face = new Mesh(new PlaneGeometry(8, 8), new MeshBasicMaterial({ map: faceTex, transparent: true, alphaTest: 0.5, side: DoubleSide }));
  face.position.set(0, 4, 4.62);
  face.visible = false;
  skin.head.add(face);

  // thin lines over the picture (a see-through layer on top of the 3D view)
  const scan = document.createElement('div');
  scan.className = 'glitch-scan';
  host.appendChild(scan);
  const placeScan = () => {
    const c = viewer.canvas;
    scan.style.left = `${c.offsetLeft}px`;
    scan.style.top = `${c.offsetTop}px`;
    scan.style.width = `${c.offsetWidth}px`;
    scan.style.height = `${c.offsetHeight}px`;
  };

  function drawFace(t, which) {
    fg.clearRect(0, 0, 32, 32);
    const torn = hash(Math.floor(t * 4) * 1.7 + 2) < 0.45;
    const slot = Math.floor(t * 4);
    for (let row = 0; row < 32; row += 3) {
      let dx = 0;
      if (torn && hash(row * 0.37 + slot + 5) < 0.14) dx = Math.floor((hash(row + slot + 11) - 0.5) * 6) * 2;
      fg.drawImage(pics[which], 0, row, 32, 3, dx, row, 32, 3);
    }
    faceTex.needsUpdate = true;
  }

  return {
    /** One frame: progress 0..1, t in seconds; force = show a glitch now (when a level was just picked). */
    update(progress, t, force = false) {
      rebuild();
      placeScan();
      const { burst, level, g } = glitchBurst(progress, t, force);
      const on = progress > 0;
      // the camera's sideways direction, as seen from the player
      const cam = viewer.camera.position.clone().sub(parent.getWorldPosition(new Vector3())).setY(0).normalize();
      const right = new Vector3(cam.z, 0, -cam.x);
      const back = cam.clone().multiplyScalar(-2.5);

      // body parts snap out of place for a moment during a glitch
      const tick = Math.floor(t * 3);
      PARTS.forEach((k, i) => {
        const jump = on && burst > 0 && hash(tick * 3.1 + i * 7.7) < 0.22 + 0.12 * progress ? (hash(tick + i) - 0.5) * (1.0 + 0.6 * progress) : 0;
        skin[k].position.copy(base[k]).addScaledVector(right, jump);
      });

      // the copies follow every move of the real model, then go a bit to the sides and back
      const spread = (0.35 + 0.8 * g) * (hash(tick * 0.7) > 0.3 ? 1 : 0.3);
      const alpha = on && (burst > 0 || level > 0) ? Math.min(0.6, 0.25 + 0.3 * progress) : 0;
      player.updateMatrixWorld(true);
      const toParent = new Matrix4().copy(parent.matrixWorld).invert();
      ghosts.forEach((gh, n) => {
        for (const [src, mesh] of gh.userData.pairs) {
          mesh.matrix.multiplyMatrices(toParent, src.matrixWorld);
          let vis = true;
          for (let o = src; o && o !== parent; o = o.parent) if (!o.visible) vis = false;
          mesh.visible = vis;
          mesh.material.opacity = alpha;
        }
        gh.position.set(0, 0, 0).addScaledVector(right, n === 0 ? spread : -spread * 0.8).add(back);
        gh.visible = alpha > 0;
      });

      // you blink out for a frame now and then at the top stages
      player.visible = !(progress > 0.8 && hash(tick * 1.91) < 0.015 * progress && !force);

      // the face picture (from the start, more often at higher stages)
      const os = Math.floor(t / 3.2);
      const since = t - os * 3.2;
      const start = hash(os + 0.3) * 1.8;
      const show = on && (force ? t % 3.2 < 1.3 : hash(os + 4.77) < 0.2 + 0.45 * progress && since > start && since < start + 1.3) && hash(Math.floor(t * 5) + 0.4) > 0.15;
      face.visible = show;
      if (show) drawFace(t, hash(os + 4.9) < 0.6 ? 'bsod' : 'warn');

      scan.style.opacity = on ? String(Math.min(1, Math.max(0, (progress - 0.35) / 0.65)) * (0.5 + 0.5 * g)) : '0';
    },
    dispose() {
      freeGhosts();
      for (const k of PARTS) skin[k].position.copy(base[k]);
      player.visible = true;
      skin.head.remove(face);
      face.geometry.dispose();
      face.material.dispose();
      faceTex.dispose();
      scan.remove();
    },
  };
}
