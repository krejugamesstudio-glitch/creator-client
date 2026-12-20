// Statrack "Midas" in the launcher: the same gold as in the game (see the mod's Midas.java), for the Wardrobe card
// and the 3D preview. The gold starts at the hands and climbs the arms, the chest, the legs and last the head.
export const MIDAS_LEVELS = [10, 25, 50, 100, 175, 275, 400, 550, 750, 1000];

export function midasLevel(kills) {
  let l = 0;
  while (l < MIDAS_LEVELS.length && kills >= MIDAS_LEVELS[l]) l++;
  return l;
}

function limb(lx, ly, end, start) {
  if (ly < 4) return lx < 8 ? start : end;
  return start + (end - start) * ((ly - 4) / 11);
}

// how late a skin pixel turns gold: 0 = first (hands), 1 = last (top of the head)
function spread(u, v) {
  for (const [x, y] of [[40, 16], [40, 32], [32, 48], [48, 48]]) if (u >= x && u < x + 16 && v >= y && v < y + 16) return limb(u - x, v - y, 0, 0.3);
  for (const [x, y] of [[16, 16], [16, 32]]) {
    if (u >= x && u < x + 24 && v >= y && v < y + 16) {
      const ly = v - y;
      if (ly < 4) return u - x < 12 ? 0.32 : 0.5;
      return 0.32 + (0.18 * (ly - 4)) / 11;
    }
  }
  for (const [x, y] of [[0, 16], [0, 32], [16, 48], [0, 48]]) if (u >= x && u < x + 16 && v >= y && v < y + 16) return limb(u - x, v - y, 0.75, 0.5);
  if (v < 16) return v < 8 ? (u % 32 < 16 ? 1 : 0.8) : 0.8 + (0.2 * (15 - v)) / 7;
  return 1;
}

// real gold, from deep shadow to warm highlight (no pale yellow, no white) - the same as the mod's Midas.java
const GOLD = [[0x3c, 0x22, 0x04], [0x6e, 0x42, 0x07], [0xa5, 0x6b, 0x0e], [0xcf, 0x93, 0x1f], [0xe9, 0xb8, 0x45], [0xf4, 0xcd, 0x6e]];
function goldOf(lum, light) {
  const t = Math.max(0, Math.min(0.999, (lum - 0.06) * 1.3 * light + 0.05)) * (GOLD.length - 1);
  const i = Math.floor(t);
  const f = t - i;
  return GOLD[i].map((c, k) => c + (GOLD[i + 1][k] - c) * f);
}
// where a pixel sits on its face, top (0) to bottom (1): metal is a bit lighter at the top
function faceY(v) {
  if (v < 16) return v < 8 ? 0.15 : (v - 8) / 7;
  const ly = v % 16;
  return ly < 4 ? 0.15 : (ly - 4) / 11;
}
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Gilds 64x64 RGBA pixels `src` into `out` up to `progress` (0..1). With `time` (seconds) a shine runs over the
// gold like in the game's shader, so the preview glitters instead of looking like a yellow skin.
export function gildPixels(src, out, progress, time = null) {
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const o = (y * 64 + x) * 4;
      out[o] = src[o];
      out[o + 1] = src[o + 1];
      out[o + 2] = src[o + 2];
      out[o + 3] = src[o + 3];
      if (!src[o + 3]) continue;
      const g = Math.max(0, Math.min(1, (progress * 1.2 - spread(x, y)) / 0.12));
      if (g <= 0) continue;
      const gold = goldOf((0.3 * src[o] + 0.59 * src[o + 1] + 0.11 * src[o + 2]) / 255, 1.1 - 0.2 * faceY(y));
      if (g < 1) {
        // the gold edge glows a little while it spreads
        const seam = 1 - Math.abs(g - 0.5) * 2;
        gold[0] = Math.min(244, gold[0] + 40 * seam);
        gold[1] = Math.min(205, gold[1] + 30 * seam);
      }
      if (time !== null) {
        const ph = (((x / 64) * 1.3 + y / 64) * 0.9 - time * 0.4) % 1;
        const p = ph < 0 ? ph + 1 : ph;
        const glint = smooth(0, 0.035, p) * (1 - smooth(0.035, 0.11, p));
        gold[0] = Math.min(250, gold[0] + 70 * glint);
        gold[1] = Math.min(222, gold[1] + 60 * glint);
        gold[2] = Math.min(150, gold[2] + 40 * glint);
      }
      for (let c = 0; c < 3; c++) out[o + c] = src[o + c] + (gold[c] - src[o + c]) * g;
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

// The skin (data URL) with gold up to `progress` (0..1), as a 64x64 canvas.
export async function gildCanvas(dataUrl, progress) {
  const img = await loadImage(dataUrl);
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const g = cv.getContext('2d');
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, 64, 64);
  const src = new Uint8ClampedArray(data.data);
  gildPixels(src, data.data, progress);
  g.putImageData(data, 0, 0);
  return cv;
}

// The Wardrobe card: a flat front view of you, gilded to `progress`.
export async function midasCard(dataUrl, slim, progress) {
  const skin = await gildCanvas(dataUrl, progress);
  const aw = slim ? 3 : 4;
  const cv = document.createElement('canvas');
  cv.width = 16 * 6;
  cv.height = 32 * 6;
  const g = cv.getContext('2d');
  g.imageSmoothingEnabled = false;
  const part = (sx, sy, w, h, dx, dy) => g.drawImage(skin, sx, sy, w, h, dx * 6, dy * 6, w * 6, h * 6);
  // base layer, then the outer layer on top
  for (const [hx, hy, bx, by, rax, ray, lax, lay, rlx, rly, llx, lly] of [
    [8, 8, 20, 20, 44, 20, 36, 52, 4, 20, 20, 52],
    [40, 8, 20, 36, 44, 36, 52, 52, 4, 36, 4, 52],
  ]) {
    part(hx, hy, 8, 8, 4, 0);
    part(bx, by, 8, 12, 4, 8);
    part(rax, ray, aw, 12, 4 - aw, 8);
    part(lax, lay, aw, 12, 12, 8);
    part(rlx, rly, 4, 12, 4, 20);
    part(llx, lly, 4, 12, 8, 20);
  }
  return cv.toDataURL('image/png');
}
