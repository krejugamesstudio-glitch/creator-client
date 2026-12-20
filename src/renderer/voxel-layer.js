// 3D second skin layer: every visible pixel of the outer layer (hair, jacket, sleeves...) becomes a small block
// instead of a flat picture floating over the body, like the popular "3D skin layers" mods.
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';

// size of each body part in skin pixels and where its outer layer sits on the 64x64 skin
const PARTS = [
  { key: 'head', w: 8, h: 8, d: 8, u: 32, v: 0, out: 0.42, depth: 0.5 },
  { key: 'body', w: 8, h: 12, d: 4, u: 16, v: 32, out: 0.3, depth: 0.38 },
  { key: 'rightArm', w: 4, slimW: 3, h: 12, d: 4, u: 40, v: 32, out: 0.3, depth: 0.38 },
  { key: 'leftArm', w: 4, slimW: 3, h: 12, d: 4, u: 48, v: 48, out: 0.3, depth: 0.38 },
  { key: 'rightLeg', w: 4, h: 12, d: 4, u: 0, v: 32, out: 0.3, depth: 0.38 },
  { key: 'leftLeg', w: 4, h: 12, d: 4, u: 0, v: 48, out: 0.3, depth: 0.38 },
];

const material = new MeshStandardMaterial({ vertexColors: true });

// The six faces of one part: where each face's picture is on the skin, and how a pixel (column i, row j)
// of that picture maps onto the box (same orientation as skinview3d's own boxes).
function faces(w, h, d) {
  return [
    // axis: which coordinate is fixed (and its sign); grid: size of the picture; pos(i, j) -> the two free coordinates
    { n: [0, 0, 1], rect: [d, d, w, h], pos: (i, j) => [-w / 2 + i + 0.5, h / 2 - j - 0.5, d / 2] }, // front
    { n: [0, 0, -1], rect: [2 * d + w, d, w, h], pos: (i, j) => [w / 2 - i - 0.5, h / 2 - j - 0.5, -d / 2] }, // back
    { n: [1, 0, 0], rect: [d + w, d, d, h], pos: (i, j) => [w / 2, h / 2 - j - 0.5, d / 2 - i - 0.5] }, // +x side
    { n: [-1, 0, 0], rect: [0, d, d, h], pos: (i, j) => [-w / 2, h / 2 - j - 0.5, -d / 2 + i + 0.5] }, // -x side
    { n: [0, 1, 0], rect: [d, 0, w, d], pos: (i, j) => [-w / 2 + i + 0.5, h / 2, -d / 2 + j + 0.5] }, // top
    { n: [0, -1, 0], rect: [d + w, 0, w, d], pos: (i, j) => [-w / 2 + i + 0.5, -h / 2, -d / 2 + j + 0.5] }, // bottom
  ];
}

// the 6 faces of a block, as 2 triangles each
const CUBE = [
  [[1, 0, 0], [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]]],
  [[-1, 0, 0], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]]],
  [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
  [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
  [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
  [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
];

function buildPart(px, part, slim) {
  const w = slim && part.slimW ? part.slimW : part.w;
  const { h, d } = part;
  const pos = [];
  const nor = [];
  const col = [];
  const lin = (c) => c / 255; // same colour handling as skinview3d's own skin texture
  for (const f of faces(w, h, d)) {
    const [rx, ry, rw, rh] = f.rect;
    const opaque = (i, j) => i >= 0 && j >= 0 && i < rw && j < rh && px(part.u + rx + i, part.v + ry + j)[3] > 40;
    for (let j = 0; j < rh; j++) {
      for (let i = 0; i < rw; i++) {
        if (!opaque(i, j)) continue;
        const [r, g, b] = px(part.u + rx + i, part.v + ry + j);
        const c = [lin(r), lin(g), lin(b)];
        const p = f.pos(i, j);
        // the block sits on the face: its outer side a little off the body, its inner side sunk into it
        const mid = part.out - part.depth / 2;
        const centre = p.map((v, k) => v + f.n[k] * mid);
        const half = p.map((v, k) => (f.n[k] ? part.depth / 2 : 0.5));
        for (const [n, quad] of CUBE) {
          // skip the side of a block that touches the next block on the same face (never seen)
          const along = n.map((v, k) => (f.n[k] ? 0 : v));
          if (along.some((v) => v)) {
            // which neighbour in picture coordinates lies in direction n
            const here = f.pos(i, j);
            const step = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([di, dj]) => {
              const q = f.pos(i + di, j + dj);
              return q.every((v, k) => Math.abs(v - here[k] - n[k]) < 1e-6);
            });
            if (step && opaque(i + step[0], j + step[1])) continue;
          }
          if (n.every((v, k) => v === -f.n[k])) continue; // the side facing into the body
          const v4 = quad.map((q) => q.map((s, k) => centre[k] + s * half[k]));
          for (const idx of [0, 1, 2, 0, 2, 3]) {
            pos.push(...v4[idx]);
            nor.push(...n);
            col.push(...c);
          }
        }
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  return geo;
}

// Call after viewer.loadSkin(): hides the flat outer layer and puts the blocks in its place.
export function voxelizeOuterLayer(viewer) {
  const skin = viewer.playerObject.skin;
  const canvas = viewer.skinCanvas;
  if (!canvas || canvas.width < 64 || canvas.height < 64) return;
  const data = canvas.getContext('2d').getImageData(0, 0, 64, 64).data;
  const px = (x, y) => {
    const o = (y * 64 + x) * 4;
    return [data[o], data[o + 1], data[o + 2], data[o + 3]];
  };
  for (const part of PARTS) {
    const bp = skin[part.key];
    const outer = bp.outerLayer;
    const old = outer.parent.getObjectByName('voxels');
    if (old) {
      old.geometry.dispose();
      outer.parent.remove(old);
    }
    const mesh = new Mesh(buildPart(px, part, skin.slim), material);
    mesh.name = 'voxels';
    mesh.position.copy(outer.position);
    outer.parent.add(mesh);
    outer.visible = false;
  }
}
