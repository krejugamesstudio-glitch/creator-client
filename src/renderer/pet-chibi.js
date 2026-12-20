// The chibi of your own skin, for the Wardrobe. The animations are the chibi frames exported from nogard.dev's
// Minecraft Chibi Skin Maker (the same file the game mod uses): for every pixel of every frame it says which
// skin pixel goes there and how it is shaded, so the frames are drawn from any skin.
import framesFile from './chibi_frames.bin.gz';

const FEET_Y = 54;
let parsed = null;

async function load() {
  if (parsed) return parsed;
  const stream = new Blob([framesFile]).stream().pipeThrough(new DecompressionStream('gzip'));
  const buf = new Uint8Array(await new Response(stream).arrayBuffer());
  const dv = new DataView(buf.buffer);
  let o = 4;
  const w = dv.getUint16(o), h = dv.getUint16(o + 2), n = dv.getUint16(o + 4), clipCount = dv.getUint16(o + 6);
  o += 8;
  const clips = {};
  for (let i = 0; i < clipCount; i++) {
    const len = buf[o++];
    const name = new TextDecoder().decode(buf.subarray(o, o + len));
    o += len;
    const start = dv.getUint16(o), count = dv.getUint16(o + 2);
    o += 4;
    const delays = [];
    for (let k = 0; k < count; k++, o += 2) delays.push(Math.max(1, dv.getUint16(o)));
    clips[name] = { start, count, delays, total: delays.reduce((a, b) => a + b, 0) };
  }
  parsed = { w, h, n, clips, data: buf.subarray(o) };
  return parsed;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// the skin's pixels (64x64 RGBA; an old 64x32 skin gets its left arm and leg from the right ones)
async function skinPixels(url) {
  const img = await loadImage(url);
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  if (img.height === 32) {
    const part = (sx, sy, dx, dy, w, h) => {
      g.save();
      g.translate(dx + w, dy);
      g.scale(-1, 1);
      g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
      g.restore();
    };
    part(4, 16, 20, 48, 4, 4); part(8, 16, 24, 48, 4, 4); part(0, 20, 24, 52, 4, 12); part(4, 20, 20, 52, 4, 12); part(8, 20, 16, 52, 4, 12); part(12, 20, 28, 52, 4, 12);
    part(44, 16, 36, 48, 4, 4); part(48, 16, 40, 48, 4, 4); part(40, 20, 40, 52, 4, 12); part(44, 20, 36, 52, 4, 12); part(48, 20, 32, 52, 4, 12); part(52, 20, 44, 52, 4, 12);
  }
  return g.getImageData(0, 0, 64, 64).data;
}

// a slim (Alex style) skin: the spare columns at the back of the right arm are empty
function isSlim(skin) {
  for (let y = 20; y < 32; y++) if (skin[(y * 64 + 54) * 4 + 3] || skin[(y * 64 + 55) * 4 + 3]) return false;
  return true;
}

// the frames were made with 4-pixel arms: on a slim skin each arm face moves to its slim place (no black pixels)
function slimU(u, v) {
  for (const [ax, ay] of [[40, 16], [40, 32], [32, 48], [48, 48]]) {
    const lx = u - ax, ly = v - ay;
    if (lx < 0 || lx >= 16 || ly < 0 || ly >= 16) continue;
    if (ly < 4) {
      if (lx >= 4 && lx < 8) return ax + 4 + Math.min(lx - 4, 2);
      if (lx >= 8 && lx < 12) return ax + 7 + Math.min(lx - 8, 2);
      return u;
    }
    if (lx < 4) return u;
    if (lx < 8) return ax + 4 + Math.min(lx - 4, 2);
    if (lx < 12) return ax + 7 + (lx - 8);
    return ax + 11 + Math.min(lx - 12, 2);
  }
  return u;
}

// one frame drawn from a skin, as ImageData
function frameImage(F, skin, frame, slim = isSlim(skin)) {
  const { w, h, data } = F;
  const out = new ImageData(w, h);
  const px = out.data;
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = ((frame * h + y) * w + x) * 12;
      const t = data[o];
      if (!t) continue;
      const p = (y * w + x) * 4;
      if (t === 2) {
        px[p] = data[o + 1]; px[p + 1] = data[o + 2]; px[p + 2] = data[o + 3]; px[p + 3] = data[o + 4];
        continue;
      }
      let [bu, bv, ou, ov, ar, ag, ab, fo, br, bg, bb] = data.subarray(o + 1, o + 12);
      if (slim) {
        if (bu < 64 && bv < 64) bu = slimU(bu, bv);
        if (ou < 64 && ov < 64) ou = slimU(ou, ov);
      }
      let s;
      if (ou < 64 && ov < 64 && skin[(ov * 64 + ou) * 4 + 3] >= 128) {
        s = (ov * 64 + ou) * 4;
        if (fo) { ar = ag = ab = fo; br = bg = bb = 0; }
      } else if (bu < 64 && bv < 64) {
        s = (bv * 64 + bu) * 4;
      } else continue;
      px[p] = clamp((skin[s] * ar) / 200 + br);
      px[p + 1] = clamp((skin[s + 1] * ag) / 200 + bg);
      px[p + 2] = clamp((skin[s + 2] * ab) / 200 + bb);
      px[p + 3] = 255;
    }
  }
  return out;
}

/** a still picture of the chibi (for the Wardrobe card), as a data URL */
export async function chibiIcon(skinUrl) {
  const F = await load();
  const skin = await skinPixels(skinUrl);
  const img = frameImage(F, skin, F.clips.idle.start);
  const c = document.createElement('canvas');
  c.width = 40;
  c.height = 40;
  const tmp = document.createElement('canvas');
  tmp.width = F.w;
  tmp.height = F.h;
  tmp.getContext('2d').putImageData(img, 0, 0);
  c.getContext('2d').drawImage(tmp, 14, 18, 40, 40, 0, 0, 40, 40); // the figure is about x 22..46, y 21..54
  return c.toDataURL('image/png');
}

/** the moving chibi for the 3D preview: a flat picture that always faces the camera */
export function createChibi(three) {
  const { Sprite, SpriteMaterial, CanvasTexture, NearestFilter } = three;
  const canvas = document.createElement('canvas');
  canvas.width = 70; // the frame size, set before the texture is made (its size cannot change later)
  canvas.height = 74;
  const tex = new CanvasTexture(canvas);
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  const sprite = new Sprite(new SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.5 }));
  let F = null, frames = null, clip = 'idle', clipT = 0, wait = 3, shown = -1;
  const order = ['wave', 'dance', 'cheer', 'happysway', 'spin', 'clap', 'joy', 'bow'];
  let next = 0;
  const ctx = canvas.getContext('2d');
  return {
    object: sprite,
    feetY: FEET_Y,
    async setSkin(url) {
      F = await load();
      const skin = await skinPixels(url);
      frames = [];
      const slim = isSlim(skin);
      for (let i = 0; i < F.n; i++) frames.push(frameImage(F, skin, i, slim));
      shown = -1;
    },
    update(dt) {
      if (!F || !frames) return;
      clipT += dt * 1000;
      const c = F.clips[clip];
      if (clip === 'idle' && clipT > wait * 1000) {
        clip = order[next++ % order.length];
        clipT = 0;
      } else if (clip !== 'idle' && clipT > Math.max(c.total, 2400)) {
        clip = 'idle';
        clipT = 0;
        wait = 2.5 + Math.random() * 2;
      }
      const cl = F.clips[clip];
      let t = clipT % cl.total, f = 0;
      while (f < cl.count - 1 && t >= cl.delays[f]) t -= cl.delays[f++];
      const idx = cl.start + f;
      if (idx !== shown) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.putImageData(frames[idx], 0, 0);
        tex.needsUpdate = true;
        shown = idx;
      }
    },
  };
}
