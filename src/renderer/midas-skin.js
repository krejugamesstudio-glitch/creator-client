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

const GOLD = [[0x3a, 0x22, 0x00], [0x86, 0x55, 0x00], [0xd9, 0x9a, 0x12], [0xff, 0xd2, 0x4a], [0xff, 0xf4, 0xc2]];
function goldOf(lum) {
  const t = Math.max(0, Math.min(0.999, lum * 1.15 + 0.08)) * (GOLD.length - 1);
  const i = Math.floor(t);
  const f = t - i;
  return GOLD[i].map((c, k) => c + (GOLD[i + 1][k] - c) * f);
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
  const px = data.data;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const o = (y * 64 + x) * 4;
      if (!px[o + 3]) continue;
      const k = Math.max(0, Math.min(1, (progress * 1.2 - spread(x, y)) / 0.12)) * 0.93;
      if (k <= 0) continue;
      let gold = goldOf((0.3 * px[o] + 0.59 * px[o + 1] + 0.11 * px[o + 2]) / 255);
      if (k > 0.55 && (x * 7 + y * 13) % 17 === 0) gold = gold.map((c) => c + (255 - c) * 0.35);
      for (let c = 0; c < 3; c++) px[o + c] = px[o + c] + (gold[c] - px[o + c]) * k;
    }
  }
  g.putImageData(data, 0, 0);
  return cv;
}

export async function gildSkin(dataUrl, progress) {
  return (await gildCanvas(dataUrl, progress)).toDataURL('image/png');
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
