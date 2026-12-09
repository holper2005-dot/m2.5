// Procedurally painted 256px tileable textures (no external assets, no licences).
import { Rng } from '../sim/rng.js';
const SIZE = 256;
const cl = v => (v < 0 ? 0 : v > 255 ? 255 : v);

function base(ctx, rgb, amp, rng) {
  const img = ctx.createImageData(SIZE, SIZE), d = img.data;
  for (let i = 0; i < SIZE * SIZE; i++) {
    const n = (rng.next() - 0.5) * amp;
    d[i * 4] = cl(rgb[0] + n); d[i * 4 + 1] = cl(rgb[1] + n); d[i * 4 + 2] = cl(rgb[2] + n); d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function stains(ctx, rng, n, rgba) {
  for (let i = 0; i < n; i++) {
    const x = rng.range(70, 186), y = rng.range(70, 186), r = rng.range(30, 60);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  }
}
function grain(ctx, rng, n, rgba, vertical) {
  ctx.fillStyle = rgba;
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, SIZE), b = rng.range(0, SIZE), l = rng.range(20, 90);
    vertical ? ctx.fillRect(a, b, 1, Math.min(l, SIZE - b)) : ctx.fillRect(a, b, Math.min(l, SIZE - a), 1);
  }
}

const PAINT = {
  wall(ctx, rng) {
    base(ctx, [112, 104, 86], 22, rng);
    for (let x = 0; x < SIZE; x += 32) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x, 0, 16, SIZE); ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x, 0, 1, SIZE); }
    stains(ctx, rng, 5, 'rgba(40,30,20,0.18)'); grain(ctx, rng, 14, 'rgba(30,25,15,0.10)', true);
  },
  floor(ctx, rng) {
    base(ctx, [88, 60, 38], 14, rng);
    for (let r = 0; r < 4; r++) {
      const y = r * 64;
      ctx.fillStyle = rng.next() > 0.5 ? 'rgba(255,230,200,0.06)' : 'rgba(0,0,0,0.10)'; ctx.fillRect(0, y, SIZE, 64);
      ctx.fillStyle = 'rgba(10,5,0,0.55)'; ctx.fillRect(0, y, SIZE, 2); ctx.fillRect(Math.floor(rng.range(10, 240)), y, 2, 64);
    }
    grain(ctx, rng, 160, 'rgba(30,15,5,0.16)', false);
  },
  ceiling(ctx, rng) { base(ctx, [150, 146, 136], 16, rng); stains(ctx, rng, 4, 'rgba(60,50,30,0.2)'); },
  wood(ctx, rng) { base(ctx, [62, 42, 28], 12, rng); grain(ctx, rng, 120, 'rgba(15,8,3,0.22)', true); },
  concrete(ctx, rng) { base(ctx, [110, 112, 114], 30, rng); stains(ctx, rng, 6, 'rgba(20,20,20,0.18)'); },
};

PAINT.tile = (ctx, rng) => {
  base(ctx, [150, 160, 156], 12, rng);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { ctx.fillStyle = (x + y) % 2 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)'; ctx.fillRect(x * 64, y * 64, 64, 64); }
  ctx.fillStyle = 'rgba(30,35,32,0.7)';
  for (let i = 0; i < 4; i++) { ctx.fillRect(i * 64, 0, 2, SIZE); ctx.fillRect(0, i * 64, SIZE, 2); }
  stains(ctx, rng, 4, 'rgba(50,60,40,0.22)');
};
PAINT.fabric = (ctx, rng) => {
  base(ctx, [92, 48, 46], 26, rng);
  for (let i = 0; i < SIZE; i += 4) { ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(i, 0, 1, SIZE); ctx.fillRect(0, i, SIZE, 1); }
};
PAINT.paper = (ctx, rng) => { base(ctx, [214, 204, 170], 14, rng); stains(ctx, rng, 3, 'rgba(90,60,20,0.25)'); };
PAINT.metal = (ctx, rng) => { base(ctx, [128, 132, 136], 14, rng); grain(ctx, rng, 140, 'rgba(255,255,255,0.10)', false); };

export const MATERIALS = {
  wall:     { tex: 'wall',     uv: 0.5, tint: [1, 1, 1] },
  floor:    { tex: 'floor',    uv: 0.5, tint: [1, 1, 1] },
  ceiling:  { tex: 'ceiling',  uv: 0.4, tint: [1, 1, 1] },
  wood:     { tex: 'wood',     uv: 1.0, tint: [1, 1, 1] },
  concrete: { tex: 'concrete', uv: 0.5, tint: [1, 1, 1] },
  tile:     { tex: 'tile',     uv: 0.6, tint: [1, 1, 1] },
  fabric:   { tex: 'fabric',   uv: 1.5, tint: [1, 1, 1] },
  paper:    { tex: 'paper',    uv: 3.0, tint: [1, 1, 1] },
  metal:    { tex: 'metal',    uv: 1.0, tint: [0.8, 0.82, 0.85] },
  brass:    { tex: 'metal',    uv: 6.0, tint: [1.7, 1.25, 0.45] },
  door:     { tex: 'wood',     uv: 1.0, tint: [1.25, 1.05, 0.85] },
  plastic:  { tex: 'paper',    uv: 8.0, tint: [1.0, 1.0, 0.95] },
};

export function paintTexture(kind) {
  const c = document.createElement('canvas'); c.width = c.height = SIZE;
  const rng = new Rng([...kind].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7));
  PAINT[kind](c.getContext('2d'), rng);
  return c;
}
