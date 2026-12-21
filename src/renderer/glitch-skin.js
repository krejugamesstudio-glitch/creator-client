// Statrack "Glitch" in the launcher: the Wardrobe preview (the 3D skin glitches frame by frame) and the card picture.
// In the game the same look is drawn by a shader; here it is painted into the 64x64 skin and onto the card.
// 10 stages, like Midas: the first kill already starts it, the last stage at 1000 kills
export const GLITCH_STAGES = [1, 25, 50, 100, 175, 275, 400, 550, 750, 1000]; // kills for stage I..X
export const GLITCH_FULL = 1000;

export function glitchStage(kills) {
  let s = 0;
  while (s < GLITCH_STAGES.length && kills >= GLITCH_STAGES[s]) s++;
  return s;
}

const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const hash2 = (a, b) => hash(a * 12.9898 + b * 78.233);

// the face picture at 8x8 (the skin's own size): a blue screen with a sad face, or the warning sign
const BSOD8 = ['bbbbbbbb', 'bwbbwbbb', 'bbbwbbbb', 'bbbwbbbb', 'bwbbwbbb', 'bbbbbbbb', 'bwwwwwbb', 'bbbbbbbb'];
const WARN8 = ['...kk...', '..kyyk..', '..kydk..', '.kyydyk.', '.kyyyyk.', 'kyyydyyk', 'kyyyyyyk', 'kkkkkkkk'];
const COL = { b: [10, 79, 214], w: [255, 255, 255], k: [32, 24, 32], y: [240, 224, 32], d: [80, 80, 80] };

/**
 * Paints the Glitch at `progress` (0..1) into a 64x64 skin (RGBA arrays), at time `t` (s). The effects come in bursts:
 * rarely at the start, often at the end; rows jump sideways, pixels turn into noise, and now and then the face shows a
 * blue screen or the warning sign.
 */
export function glitchPixels(src, out, progress, t, { face = true, force = false } = {}) {
  out.set(src);
  if (progress <= 0) return;
  const slot = Math.floor(t * 1.25);
  let burst = hash(slot) < 0.14 + 0.3 * progress ? 0.55 + 0.45 * hash(slot + 0.5) : 0;
  if (force) burst = Math.max(burst, 0.35 + 0.55 * progress);
  const level = Math.max(0, (progress - 0.55) / 0.45) * 0.3;
  const g = Math.min(1, burst * (0.5 + 0.5 * progress) + level);
  const pslot = Math.floor(t * 3);
  if (g > 0) {
    // rows jump one pixel sideways (inside their 8 or 16 wide face block)
    for (let y = 0; y < 64; y++) {
      if (hash2(y, pslot) >= g * 0.16) continue;
      const dir = hash2(y, pslot + 7) > 0.5 ? 1 : -1;
      const row = src.slice(y * 256, y * 256 + 256);
      for (let x = 0; x < 64; x++) {
        const sx = Math.min(63, Math.max(0, x - dir));
        if (row[sx * 4 + 3] === 0 || row[x * 4 + 3] === 0) continue;
        for (let c = 0; c < 4; c++) out[y * 256 + x * 4 + c] = row[sx * 4 + c];
      }
    }
    // single pixels turn into noise colours (from stage II)
    if (progress >= 0.25) {
      for (let i = 0; i < 4096; i++) {
        if (out[i * 4 + 3] === 0 || hash2(i, pslot * 1.37) >= g * 0.022) continue;
        const k = hash2(i, pslot * 2.11);
        const c = k < 0.33 ? [255, 26, 190] : k < 0.66 ? [26, 240, 255] : k < 0.85 ? [255, 255, 255] : [5, 5, 5];
        out.set(c, i * 4);
      }
    }
  }
  // the face picture (the 3D preview draws its own, sharper one)
  if (!face) return;
  const os = Math.floor(t / 3.2);
  const since = t - os * 3.2;
  const start = hash(os + 0.3) * 1.8;
  if (progress > 0.02 && hash(os + 4.77) < 0.2 + 0.45 * progress && since > start && since < start + 1.3 && hash(Math.floor(t * 5) + 0.4) > 0.15) {
    const pic = hash(os + 4.9) < 0.6 ? BSOD8 : WARN8;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const ch = pic[y][x];
      if (ch === '.') continue;
      for (const fx of [8, 40]) {
        const i = ((8 + y) * 64 + fx + x) * 4;
        if (fx === 40 && out[i + 3] === 0) continue;
        out.set([...COL[ch], 255], i);
      }
    }
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// The card picture: you, front view, with a blue screen on the face, shifted rows and magenta/cyan split edges.
export async function glitchCard(dataUrl, slim) {
  const img = await loadImage(dataUrl);
  const skin = document.createElement('canvas');
  skin.width = 64; skin.height = 64;
  skin.getContext('2d').drawImage(img, 0, 0);
  const S = 6, aw = slim ? 3 : 4;
  const fig = document.createElement('canvas');
  fig.width = 16 * S; fig.height = 32 * S;
  const f = fig.getContext('2d');
  f.imageSmoothingEnabled = false;
  const part = (sx, sy, w, h, dx, dy) => f.drawImage(skin, sx, sy, w, h, dx * S, dy * S, w * S, h * S);
  for (const [hx, hy, bx, by, rax, ray, lax, lay, rlx, rly, llx, lly] of [
    [8, 8, 20, 20, 44, 20, 36, 52, 4, 20, 20, 52],
    [40, 8, 20, 36, 44, 36, 52, 52, 4, 36, 4, 52],
  ]) {
    part(hx, hy, 8, 8, 4, 0); part(bx, by, 8, 12, 4, 8);
    part(rax, ray, aw, 12, 4 - aw, 8); part(lax, lay, aw, 12, 12, 8);
    part(rlx, rly, 4, 12, 4, 20); part(llx, lly, 4, 12, 8, 20);
  }
  // blue screen on the face (finer than the skin, like in game)
  const fx = 4 * S, fy = 0, u = (8 * S) / 32;
  f.fillStyle = '#0a4fd6'; f.fillRect(fx, fy, 8 * S, 8 * S);
  f.fillStyle = '#fff';
  for (const [x, y, w, h] of [[6, 8, 3, 3], [6, 17, 3, 3], [16, 6, 2, 2], [14, 8, 2, 4], [13, 12, 2, 6], [14, 18, 2, 4], [16, 22, 2, 2], [6, 26, 18, 1], [6, 28, 12, 1]]) {
    f.fillRect(fx + x * u, fy + y * u, w * u, h * u);
  }
  // a few rows of the figure shifted sideways
  const out = document.createElement('canvas');
  out.width = fig.width + 4 * S; out.height = fig.height;
  const o = out.getContext('2d');
  o.imageSmoothingEnabled = false;
  const tint = (color) => {
    const c = document.createElement('canvas');
    c.width = fig.width; c.height = fig.height;
    const g = c.getContext('2d');
    g.drawImage(fig, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return c;
  };
  o.globalAlpha = 0.55;
  o.drawImage(tint('#ff2bd0'), 2 * S - 5, 0);
  o.drawImage(tint('#2be8ff'), 2 * S + 5, 0);
  o.globalAlpha = 1;
  const rows = [[11, 2], [15, 1], [24, -1], [26, 2]];
  let y = 0;
  for (const [ry, shift] of [[0, 0], ...rows, [32, 0]]) {
    if (ry > y) o.drawImage(fig, 0, y * S, fig.width, (ry - y) * S, 2 * S, y * S, fig.width, (ry - y) * S);
    y = ry;
    if (ry < 32) {
      o.drawImage(fig, 0, ry * S, fig.width, S, 2 * S + shift * S, ry * S, fig.width, S);
      y = ry + 1;
    }
  }
  return out.toDataURL('image/png');
}
