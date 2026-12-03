// Procedural textures drawn on <canvas>. Nothing is downloaded: every surface is
// generated at start-up, which keeps the project self-contained and free.
// When we later upgrade to photo-scanned PBR textures (e.g. CC0 sets from
// ambientCG / Poly Haven), only materials.ts needs to change.
import * as THREE from 'three';

// ───────────────────────────── helpers ─────────────────────────────

export function rng(seed: number): () => number {
  // mulberry32: small, fast, deterministic
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return [c, ctx];
}

/** Tileable value noise, `cells` lattice cells across, smooth-step interpolated. */
function valueNoise(size: number, cells: number, r: () => number): Float32Array {
  const lat = new Float32Array(cells * cells);
  for (let i = 0; i < lat.length; i++) lat[i] = r();
  const out = new Float32Array(size * size);
  const s = cells / size;
  for (let y = 0; y < size; y++) {
    const fy = y * s;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    const ya = (y0 % cells) * cells;
    const yb = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < size; x++) {
      const fx = x * s;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const xa = x0 % cells;
      const xb = (x0 + 1) % cells;
      const a = lat[ya + xa] + (lat[ya + xb] - lat[ya + xa]) * sx;
      const b = lat[yb + xa] + (lat[yb + xb] - lat[yb + xa]) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}

/** Fractal (fBm) tileable noise in [0,1]. */
export function fbm(size: number, baseCells: number, octaves: number, seed: number, gain = 0.5): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  let cells = baseCells;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise(size, Math.min(cells, size), r);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    total += amp;
    amp *= gain;
    cells *= 2;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

/** Convert a tileable height field into a tangent-space normal map canvas. */
export function heightToNormal(h: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const [c, ctx] = canvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      let nx = -dx;
      let ny = dy;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const i = (y * size + x) * 4;
      d[i] = (nx * 0.5 + 0.5) * 255;
      d[i + 1] = (ny * 0.5 + 0.5) * 255;
      d[i + 2] = (nz * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function grayCanvas(v: Float32Array, size: number, map: (x: number) => number): HTMLCanvasElement {
  const [c, ctx] = canvas(size);
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < v.length; i++) {
    const g = Math.max(0, Math.min(255, map(v[i]) * 255));
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export interface PBRSet {
  map: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

let maxAniso = 8;
export function setMaxAnisotropy(a: number) {
  maxAniso = a;
}

export function toTexture(c: HTMLCanvasElement, srgb: boolean, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.needsUpdate = true;
  return t;
}

const cache = new Map<string, PBRSet>();
function cached(key: string, make: () => PBRSet): PBRSet {
  let v = cache.get(key);
  if (!v) {
    v = make();
    cache.set(key, v);
  }
  return v;
}

// ───────────────────────────── surfaces ─────────────────────────────

/** Weathered asphalt: dark binder, light aggregate, faint tire polish. Tiles every ~4 m. */
export function asphalt(): PBRSet {
  return cached('asphalt', () => {
    const S = 1024;
    const base = fbm(S, 8, 6, 11, 0.55);
    const fine = fbm(S, 128, 3, 12, 0.6);
    const r = rng(13);
    const [c, ctx] = canvas(S);
    const img = ctx.createImageData(S, S);
    const height = new Float32Array(S * S);
    const rough = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) {
      const v = 0.33 + base[i] * 0.08 + (fine[i] - 0.5) * 0.1;
      const g = v * 255;
      img.data[i * 4] = g * 0.98;
      img.data[i * 4 + 1] = g * 0.98;
      img.data[i * 4 + 2] = g * 1.0;
      img.data[i * 4 + 3] = 255;
      height[i] = fine[i] * 0.6 + base[i] * 0.4;
      rough[i] = 0.82 + fine[i] * 0.15;
    }
    // aggregate stones
    for (let k = 0; k < 26000; k++) {
      const x = Math.floor(r() * S);
      const y = Math.floor(r() * S);
      const rad = r() < 0.92 ? 1 : 2;
      const bright = 0.35 + r() * 0.35;
      for (let oy = -rad; oy <= rad; oy++)
        for (let ox = -rad; ox <= rad; ox++) {
          if (ox * ox + oy * oy > rad * rad + 0.5) continue;
          const xx = (x + ox + S) % S;
          const yy = (y + oy + S) % S;
          const i = yy * S + xx;
          const g = bright * 255;
          img.data[i * 4] = g;
          img.data[i * 4 + 1] = g * 0.98;
          img.data[i * 4 + 2] = g * 0.95;
          height[i] += 0.5;
          rough[i] = 0.7;
        }
    }
    ctx.putImageData(img, 0, 0);
    // a few darker patches (sealant / oil)
    for (let k = 0; k < 18; k++) {
      ctx.fillStyle = `rgba(10,10,12,${0.05 + r() * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(r() * S, r() * S, 20 + r() * 80, 10 + r() * 50, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    const roughC = grayCanvas(rough, S, (x) => x);
    return {
      map: toTexture(c, true),
      normalMap: toTexture(heightToNormal(height, S, 2.2), false),
      roughnessMap: toTexture(roughC, false),
    };
  });
}

/** Broom-finished concrete with control joints every 5 ft. One tile = 3.05 m (10 ft). */
export function concrete(): PBRSet {
  return cached('concrete', () => {
    const S = 1024;
    const n = fbm(S, 6, 6, 21, 0.55);
    const fine = fbm(S, 256, 2, 22, 0.6);
    const [c, ctx] = canvas(S);
    const img = ctx.createImageData(S, S);
    const h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const broom = Math.sin(y * 1.7) * 0.5 + 0.5;
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        const v = 0.62 + (n[i] - 0.5) * 0.18 + (fine[i] - 0.5) * 0.08;
        img.data[i * 4] = v * 255;
        img.data[i * 4 + 1] = v * 252;
        img.data[i * 4 + 2] = v * 244;
        img.data[i * 4 + 3] = 255;
        h[i] = fine[i] * 0.3 + broom * 0.15;
      }
    }
    // control joints at 0 and S/2 in both directions
    const joints = [0, S / 2];
    for (const j of joints) {
      for (let k = -2; k <= 2; k++) {
        for (let t = 0; t < S; t++) {
          const a = ((j + k + S) % S) * S + t; // horizontal line
          const b = t * S + ((j + k + S) % S); // vertical line
          for (const i of [a, b]) {
            const dark = k === 0 ? 0.45 : 0.75;
            img.data[i * 4] *= dark;
            img.data[i * 4 + 1] *= dark;
            img.data[i * 4 + 2] *= dark;
            h[i] -= k === 0 ? 1.2 : 0.5;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return {
      map: toTexture(c, true),
      normalMap: toTexture(heightToNormal(h, S, 1.6), false),
    };
  });
}

/** Speckled gray granite (Massachusetts curbing is traditionally granite). */
export function granite(): PBRSet {
  return cached('granite', () => {
    const S = 512;
    const n = fbm(S, 16, 4, 31);
    const r = rng(32);
    const [c, ctx] = canvas(S);
    const img = ctx.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      let v = 0.55 + (n[i] - 0.5) * 0.2;
      const s = r();
      if (s < 0.08) v *= 0.45;
      else if (s > 0.94) v = Math.min(1, v * 1.35);
      img.data[i * 4] = v * 255;
      img.data[i * 4 + 1] = v * 252;
      img.data[i * 4 + 2] = v * 250;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTexture(c, true), normalMap: toTexture(heightToNormal(n, S, 3), false) };
  });
}

/** Lawn: thousands of blade strokes over mottled soil-green, clover, dry spots and a few fallen leaves. 1 tile ≈ 3 m. */
export function grass(): PBRSet {
  return cached('grass', () => {
    const S = 1024;
    const r = rng(41);
    const base = fbm(S, 6, 5, 43, 0.55);
    const [c, ctx] = canvas(S);
    const img = ctx.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const v = base[i];
      img.data[i * 4] = 52 + v * 34;
      img.data[i * 4 + 1] = 74 + v * 40;
      img.data[i * 4 + 2] = 34 + v * 18;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const h = new Float32Array(S * S);
    // blades seen from above: short tapered strokes in every direction, drawn tiled
    const blade = (x: number, y: number, a: number, len: number, w: number, col: string) => {
      for (const ox of [0, -S, S])
        for (const oy of [0, -S, S]) {
          const x0 = x + ox;
          const y0 = y + oy;
          if (x0 < -40 || x0 > S + 40 || y0 < -40 || y0 > S + 40) continue;
          ctx.strokeStyle = col;
          ctx.lineWidth = w;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(x0 + Math.cos(a) * len, y0 + Math.sin(a) * len);
          ctx.stroke();
        }
    };
    ctx.lineCap = 'round';
    for (let i = 0; i < 60000; i++) {
      const x = r() * S;
      const y = r() * S;
      const bi = Math.floor(y) * S + Math.floor(x);
      const dry = base[bi] > 0.68 && r() < 0.5;
      const hue = dry ? 52 + r() * 14 : 78 + r() * 34;
      const light = (dry ? 46 : 24) + r() * 22;
      blade(x, y, r() * Math.PI * 2, 6 + r() * 12, 1.2 + r() * 1.2, `hsla(${hue},${dry ? 35 : 42 + r() * 18}%,${light}%,${0.55 + r() * 0.4})`);
    }
    // clover patches
    for (let k = 0; k < 40; k++) {
      const cx = r() * S;
      const cy = r() * S;
      for (let i = 0; i < 70; i++) {
        const x = cx + (r() - 0.5) * 60;
        const y = cy + (r() - 0.5) * 60;
        ctx.fillStyle = `hsla(${100 + r() * 15},45%,${26 + r() * 10}%,0.9)`;
        for (let l = 0; l < 3; l++) {
          ctx.beginPath();
          ctx.arc(x + Math.cos(l * 2.1) * 2.6, y + Math.sin(l * 2.1) * 2.6, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // a few fallen leaves (it's fall)
    for (let i = 0; i < 140; i++) {
      const x = r() * S;
      const y = r() * S;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(r() * Math.PI * 2);
      ctx.fillStyle = `hsl(${[8, 22, 35, 45][Math.floor(r() * 4)]},${60 + r() * 25}%,${30 + r() * 18}%)`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4 + r() * 3, 2.5 + r() * 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // height from luminance for a little relief
    const d = ctx.getImageData(0, 0, S, S).data;
    for (let i = 0; i < S * S; i++) h[i] = (d[i * 4 + 1] / 255) * 0.8;
    return { map: toTexture(c, true), normalMap: toTexture(heightToNormal(h, S, 2.5), false) };
  });
}

/** Forest floor: matted fallen leaves, twigs, needles, a little moss. 1 tile ≈ 5.5 m (UV scaled 0.55). */
export function litter(): THREE.Texture {
  return cached('litter', () => {
    const S = 1024;
    const r = rng(77);
    const n = fbm(S, 8, 5, 78);
    const [c, ctx] = canvas(S);
    const img = ctx.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const v = n[i];
      img.data[i * 4] = 70 + v * 40;
      img.data[i * 4 + 1] = 56 + v * 30;
      img.data[i * 4 + 2] = 38 + v * 18;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const pal = [
      [24, 70, 34],
      [18, 55, 28],
      [32, 75, 40],
      [42, 70, 44],
      [8, 60, 30],
      [30, 30, 24],
      [60, 30, 30],
    ];
    for (let i = 0; i < 9000; i++) {
      const x = r() * S;
      const y = r() * S;
      const [hh, ss, ll] = pal[Math.floor(r() * pal.length)];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(r() * Math.PI * 2);
      ctx.fillStyle = `hsl(${hh + (r() - 0.5) * 10},${ss}%,${ll + (r() - 0.5) * 14}%)`;
      const w = 5 + r() * 8;
      ctx.beginPath();
      ctx.ellipse(0, 0, w, w * (0.45 + r() * 0.3), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,20,12,0.5)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-w, 0);
      ctx.lineTo(w, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < 500; i++) {
      ctx.strokeStyle = `rgba(${60 + r() * 30},${44 + r() * 20},${30},0.85)`;
      ctx.lineWidth = 1.5 + r() * 2;
      const x = r() * S;
      const y = r() * S;
      const a = r() * Math.PI;
      const L = 15 + r() * 40;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L);
      ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `hsla(${85 + r() * 25},40%,${22 + r() * 10}%,0.5)`;
      ctx.beginPath();
      ctx.ellipse(r() * S, r() * S, 10 + r() * 30, 8 + r() * 20, r() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    return { map: toTexture(c, true) };
  }).map;
}

/** Low-frequency grayscale noise for large-scale color variation. */
export function macroNoise(): THREE.Texture {
  return cached('macro', () => {
    const S = 256;
    const n = fbm(S, 4, 4, 999, 0.55);
    return { map: toTexture(grayCanvas(n, S, (x) => x), false) };
  }).map;
}

/** Brushed / mill-finish aluminum: fine horizontal streaks in roughness + color. */
export function brushedAluminum(): PBRSet {
  return cached('alu', () => {
    const S = 512;
    const r = rng(51);
    const [c, ctx] = canvas(S);
    const [rc, rctx] = canvas(S);
    ctx.fillStyle = '#c9ccd0';
    ctx.fillRect(0, 0, S, S);
    rctx.fillStyle = '#6a6a6a';
    rctx.fillRect(0, 0, S, S);
    for (let k = 0; k < 2200; k++) {
      const y = r() * S;
      const x = r() * S;
      const len = 40 + r() * 260;
      const a = 0.03 + r() * 0.06;
      ctx.strokeStyle = r() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(90,95,100,${a})`;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
      const g = Math.floor(80 + r() * 60);
      rctx.strokeStyle = `rgba(${g},${g},${g},0.25)`;
      rctx.beginPath();
      rctx.moveTo(x, y);
      rctx.lineTo(x + len, y);
      rctx.stroke();
    }
    const n = fbm(S, 4, 3, 52);
    const img = ctx.getImageData(0, 0, S, S);
    for (let i = 0; i < S * S; i++) {
      const f = 0.92 + n[i] * 0.12;
      img.data[i * 4] *= f;
      img.data[i * 4 + 1] *= f;
      img.data[i * 4 + 2] *= f;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTexture(c, true), roughnessMap: toTexture(rc, false) };
  });
}

/** Hot-dip galvanized steel: mottled gray with faint spangle. */
export function galvanized(): PBRSet {
  return cached('galv', () => {
    const S = 512;
    const n = fbm(S, 12, 5, 61, 0.6);
    const sp = fbm(S, 64, 2, 62);
    const [c, ctx] = canvas(S);
    const img = ctx.createImageData(S, S);
    const rough = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) {
      const v = 0.62 + (n[i] - 0.5) * 0.22 + (sp[i] - 0.5) * 0.08;
      img.data[i * 4] = v * 255;
      img.data[i * 4 + 1] = v * 255;
      img.data[i * 4 + 2] = v * 250;
      img.data[i * 4 + 3] = 255;
      rough[i] = 0.35 + n[i] * 0.35;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTexture(c, true), roughnessMap: toTexture(grayCanvas(rough, S, (x) => x), false) };
  });
}

/** Red brick, running bond. One tile ≈ 2.4 m × 2.4 m. */
export function brick(): PBRSet {
  return cached('brick', () => {
    const S = 1024;
    const r = rng(71);
    const n = fbm(S, 32, 4, 72);
    const [c, ctx] = canvas(S);
    const h = new Float32Array(S * S).fill(0);
    ctx.fillStyle = '#8d877d';
    ctx.fillRect(0, 0, S, S);
    const rows = 32;
    const bh = S / rows;
    const bw = bh * 2.9;
    const mort = 3;
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let x = -bw; x < S + bw; x += bw) {
        const hue = 8 + r() * 10;
        const light = 28 + r() * 12;
        ctx.fillStyle = `hsl(${hue},${45 + r() * 15}%,${light}%)`;
        const bx = x + off + mort / 2;
        const by = row * bh + mort / 2;
        ctx.fillRect(bx, by, bw - mort, bh - mort);
        for (let yy = Math.max(0, Math.floor(by)); yy < Math.min(S, by + bh - mort); yy++)
          for (let xx = Math.max(0, Math.floor(bx)); xx < Math.min(S, bx + bw - mort); xx++) h[yy * S + xx] = 1;
      }
    }
    const img = ctx.getImageData(0, 0, S, S);
    for (let i = 0; i < S * S; i++) {
      const f = 0.85 + n[i] * 0.3;
      img.data[i * 4] *= f;
      img.data[i * 4 + 1] *= f;
      img.data[i * 4 + 2] *= f;
      h[i] += n[i] * 0.3;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTexture(c, true), normalMap: toTexture(heightToNormal(h, S, 1.5), false) };
  });
}

/** Painted clapboard siding (a New England staple). One tile = 2 m. */
export function clapboard(color = '#e9e4da'): PBRSet {
  return cached('clap' + color, () => {
    const S = 512;
    const [c, ctx] = canvas(S);
    const h = new Float32Array(S * S);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, S, S);
    const boards = 20;
    const bh = S / boards;
    for (let b = 0; b < boards; b++) {
      const y = b * bh;
      const g = ctx.createLinearGradient(0, y, 0, y + bh);
      g.addColorStop(0, 'rgba(0,0,0,0.22)');
      g.addColorStop(0.15, 'rgba(0,0,0,0.0)');
      g.addColorStop(1, 'rgba(255,255,255,0.06)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, S, bh);
      for (let yy = 0; yy < bh; yy++) for (let x = 0; x < S; x++) h[Math.floor(y + yy) * S + x] = yy / bh;
    }
    return { map: toTexture(c, true), normalMap: toTexture(heightToNormal(h, S, 1.2), false) };
  });
}

/** Truncated-dome detectable warning surface. */
export function truncatedDomes(color = '#b3412b'): PBRSet {
  return cached('domes' + color, () => {
    const S = 256;
    const [c, ctx] = canvas(S);
    const h = new Float32Array(S * S);
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, S, S);
    const n = 8;
    const sp = S / n;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const cx = (i + 0.5) * sp;
        const cy = (j + 0.5) * sp;
        const g = ctx.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, sp * 0.34);
        g.addColorStop(0, 'rgba(255,255,255,0.25)');
        g.addColorStop(1, 'rgba(0,0,0,0.15)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, sp * 0.34, 0, Math.PI * 2);
        ctx.fill();
        for (let y = -sp / 2; y < sp / 2; y++)
          for (let x = -sp / 2; x < sp / 2; x++) {
            const d = Math.hypot(x, y) / (sp * 0.34);
            if (d < 1) h[Math.floor(cy + y) * S + Math.floor(cx + x)] = d < 0.7 ? 1 : (1 - d) / 0.3;
          }
      }
    return { map: toTexture(c, true), normalMap: toTexture(heightToNormal(h, S, 6), false) };
  });
}

// ───────────────────────────── signal lenses ─────────────────────────────

/** LED dot pattern used as emissive map on signal lenses. */
export function ledDots(shape: 'ball' | 'arrowLeft' | 'none' = 'ball'): THREE.Texture {
  return cached('led-' + shape, () => {
    const S = 256;
    const [c, ctx] = canvas(S);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, S, S);
    // mask
    const [mc, mctx] = canvas(S);
    mctx.fillStyle = '#fff';
    if (shape === 'ball') {
      mctx.beginPath();
      mctx.arc(S / 2, S / 2, S * 0.47, 0, Math.PI * 2);
      mctx.fill();
    } else if (shape === 'arrowLeft') {
      drawArrowLeft(mctx, S);
    }
    const mask = mctx.getImageData(0, 0, S, S).data;
    const step = shape === 'ball' ? 9 : 8;
    for (let y = step / 2; y < S; y += step)
      for (let x = step / 2 + ((y / step) % 2 ? step / 2 : 0); x < S; x += step) {
        const mi = (Math.floor(y) * S + Math.floor(x)) * 4;
        if (mask[mi] < 128) continue;
        const g = ctx.createRadialGradient(x, y, 0, x, y, step * 0.55);
        g.addColorStop(0, '#fff');
        g.addColorStop(0.5, 'rgba(255,255,255,0.85)');
        g.addColorStop(1, 'rgba(255,255,255,0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - step, y - step, step * 2, step * 2);
      }
    // soft fill under the dots so the lens reads as a solid disk from far away
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.45;
    ctx.drawImage(mc, 0, 0);
    ctx.globalAlpha = 1;
    return { map: toTexture(c, true, false) };
  }).map;
}

function drawArrowLeft(ctx: CanvasRenderingContext2D, S: number) {
  const s = S / 100;
  ctx.beginPath();
  ctx.moveTo(10 * s, 50 * s);
  ctx.lineTo(44 * s, 18 * s);
  ctx.lineTo(44 * s, 38 * s);
  ctx.lineTo(88 * s, 38 * s);
  ctx.lineTo(88 * s, 62 * s);
  ctx.lineTo(44 * s, 62 * s);
  ctx.lineTo(44 * s, 82 * s);
  ctx.closePath();
  ctx.fill();
}

// ───────────────────────────── text / labels ─────────────────────────────

export interface LabelOpts {
  w?: number;
  h?: number;
  bg?: string;
  fg?: string;
  font?: string;
  border?: string;
  borderWidth?: number;
  radius?: number;
  align?: CanvasTextAlign;
  padding?: number;
}

/** Plain text label on a solid background; lines are auto-sized to fit. */
export function labelTexture(lines: string[], o: LabelOpts = {}): THREE.CanvasTexture {
  const key = 'lbl|' + lines.join('\n') + '|' + JSON.stringify(o);
  return cached(key, () => {
    const W = o.w ?? 256;
    const H = o.h ?? 64;
    const [c, ctx] = canvas(W, H);
    const r = o.radius ?? 0;
    ctx.fillStyle = o.bg ?? '#1b1d20';
    roundRect(ctx, 0, 0, W, H, r);
    ctx.fill();
    if (o.border) {
      ctx.strokeStyle = o.border;
      ctx.lineWidth = o.borderWidth ?? 4;
      const bw = (o.borderWidth ?? 4) / 2;
      roundRect(ctx, bw, bw, W - bw * 2, H - bw * 2, Math.max(0, r - bw));
      ctx.stroke();
    }
    ctx.fillStyle = o.fg ?? '#e8e8e8';
    ctx.textAlign = o.align ?? 'center';
    ctx.textBaseline = 'middle';
    const pad = o.padding ?? 6;
    const lh = (H - pad * 2) / lines.length;
    const family = o.font ?? '600 {s}px "Helvetica Neue", Arial, sans-serif';
    lines.forEach((ln, i) => {
      let size = lh * 0.78;
      ctx.font = family.replace('{s}', String(size));
      while (ctx.measureText(ln).width > W - pad * 2 && size > 6) {
        size -= 1;
        ctx.font = family.replace('{s}', String(size));
      }
      const x = ctx.textAlign === 'left' ? pad : ctx.textAlign === 'right' ? W - pad : W / 2;
      ctx.fillText(ln, x, pad + lh * (i + 0.5));
    });
    return { map: toTexture(c, true, false) };
  }).map as THREE.CanvasTexture;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Green street-name sign (MUTCD D3-1 style): white mixed-case legend, white border. */
export function streetNameSign(name: string, suffix: string): THREE.CanvasTexture {
  return cached('sns' + name + suffix, () => {
    const W = 1024;
    const H = 192;
    const [c, ctx] = canvas(W, H);
    ctx.fillStyle = '#0f6b3a';
    roundRect(ctx, 0, 0, W, H, 22);
    ctx.fill();
    ctx.strokeStyle = '#f4f4f0';
    ctx.lineWidth = 8;
    roundRect(ctx, 10, 10, W - 20, H - 20, 16);
    ctx.stroke();
    ctx.fillStyle = '#f4f4f0';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '600 118px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    const tw = ctx.measureText(name).width;
    ctx.font = '600 62px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    const sw = ctx.measureText(suffix).width;
    const x0 = (W - tw - sw - 20) / 2;
    ctx.font = '600 118px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(name, x0, 140);
    ctx.font = '600 62px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
    ctx.fillText(suffix, x0 + tw + 20, 140);
    return { map: toTexture(c, true, false) };
  }).map as THREE.CanvasTexture;
}

/** Black-on-white regulatory sign: "LEFT TURN YIELD ON [FYA]". */
export function fyaSign(): THREE.CanvasTexture {
  return cached('fyasign', () => {
    const W = 256;
    const H = 320;
    const [c, ctx] = canvas(W, H);
    ctx.fillStyle = '#f6f6f2';
    roundRect(ctx, 0, 0, W, H, 14);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 6;
    roundRect(ctx, 8, 8, W - 16, H - 16, 10);
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    ctx.font = '700 40px Arial, sans-serif';
    ctx.fillText('LEFT TURN', W / 2, 60);
    ctx.fillText('YIELD ON', W / 2, 106);
    // little signal face with flashing yellow arrow
    ctx.fillStyle = '#111';
    roundRect(ctx, W / 2 - 46, 130, 92, 168, 10);
    ctx.fill();
    ctx.save();
    ctx.translate(W / 2 - 34, 180);
    ctx.fillStyle = '#f0b400';
    drawArrowLeft(ctx, 68);
    ctx.restore();
    ctx.fillStyle = '#f0b400';
    ctx.font = '700 22px Arial, sans-serif';
    ctx.fillText('FLASHING', W / 2, 272);
    return { map: toTexture(c, true, false) };
  }).map as THREE.CanvasTexture;
}

/** R10-3e-style push-button sign: ped symbol + arrow. */
export function pushButtonSign(arrowRight: boolean, street: string): THREE.CanvasTexture {
  return cached('pbs' + arrowRight + street, () => {
    const W = 192;
    const H = 288;
    const [c, ctx] = canvas(W, H);
    ctx.fillStyle = '#f6f6f2';
    roundRect(ctx, 0, 0, W, H, 10);
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 4;
    roundRect(ctx, 6, 6, W - 12, H - 12, 8);
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.textAlign = 'center';
    ctx.font = '700 22px Arial, sans-serif';
    ctx.fillText('PUSH BUTTON', W / 2, 38);
    ctx.fillText('TO CROSS', W / 2, 64);
    ctx.font = '700 24px Arial, sans-serif';
    ctx.fillText(street, W / 2, 94);
    // walking person
    drawWalkingPerson(ctx, W / 2 - 34, 112, 68, '#111');
    // arrow
    ctx.save();
    ctx.translate(W / 2, 252);
    if (arrowRight) ctx.scale(-1, 1);
    ctx.translate(-44, -22);
    drawArrowLeft(ctx, 88);
    ctx.restore();
    return { map: toTexture(c, true, false) };
  }).map as THREE.CanvasTexture;
}

export function drawWalkingPerson(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  const s = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(52 * s, 12 * s, 10 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 14 * s;
  ctx.beginPath();
  ctx.moveTo(50 * s, 28 * s);
  ctx.lineTo(46 * s, 62 * s);
  ctx.stroke();
  ctx.lineWidth = 10 * s;
  ctx.beginPath();
  ctx.moveTo(48 * s, 32 * s);
  ctx.lineTo(30 * s, 50 * s);
  ctx.moveTo(52 * s, 34 * s);
  ctx.lineTo(70 * s, 52 * s);
  ctx.stroke();
  ctx.lineWidth = 12 * s;
  ctx.beginPath();
  ctx.moveTo(46 * s, 60 * s);
  ctx.lineTo(30 * s, 96 * s);
  ctx.moveTo(46 * s, 60 * s);
  ctx.lineTo(60 * s, 78 * s);
  ctx.lineTo(70 * s, 96 * s);
  ctx.stroke();
  ctx.restore();
}

export function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string) {
  const s = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  // palm
  roundRect(ctx, 22 * s, 42 * s, 56 * s, 50 * s, 14 * s);
  ctx.fill();
  // fingers
  const fingers = [
    [24, 12, 12, 40],
    [38, 4, 12, 46],
    [52, 6, 12, 44],
    [66, 16, 11, 36],
  ];
  for (const [fx, fy, fw, fh] of fingers) {
    roundRect(ctx, fx * s, fy * s, fw * s, fh * s, 6 * s);
    ctx.fill();
  }
  // thumb
  ctx.beginPath();
  ctx.ellipse(16 * s, 62 * s, 8 * s, 20 * s, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Window grid used on building facades. Returns color map + emissive (lit windows at night). */
export function facadeWindows(seed: number, cols: number, rows: number, style: 'brick' | 'clap'): { map: THREE.Texture; emissive: THREE.Texture } {
  const key = `facade${seed}-${cols}-${rows}-${style}`;
  const set = cached(key, () => {
    const W = 1024;
    const H = 1024;
    const r = rng(seed);
    const [c, ctx] = canvas(W, H);
    const [e, ectx] = canvas(W, H);
    ctx.clearRect(0, 0, W, H);
    ectx.fillStyle = '#000';
    ectx.fillRect(0, 0, W, H);
    const cw = W / cols;
    const rh = H / rows;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const ww = cw * 0.5;
        const wh = rh * 0.6;
        const x = i * cw + (cw - ww) / 2;
        const y = j * rh + (rh - wh) / 2;
        // frame
        ctx.fillStyle = style === 'brick' ? '#e8e2d6' : '#ffffff';
        ctx.fillRect(x - 6, y - 6, ww + 12, wh + 12);
        // glass
        const g = ctx.createLinearGradient(x, y, x + ww, y + wh);
        g.addColorStop(0, '#2b3b4a');
        g.addColorStop(0.5, '#4c6378');
        g.addColorStop(1, '#1d2731');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, ww, wh);
        // muntins
        ctx.fillStyle = style === 'brick' ? '#e8e2d6' : '#ffffff';
        ctx.fillRect(x, y + wh / 2 - 3, ww, 6);
        ctx.fillRect(x + ww / 2 - 3, y, 6, wh);
        // lit at night?
        if (r() < 0.45) {
          const warm = r() < 0.8;
          ectx.fillStyle = warm ? `rgba(255,${190 + r() * 40},${120 + r() * 50},1)` : 'rgba(190,215,255,1)';
          ectx.fillRect(x, y, ww, wh);
          ectx.fillStyle = '#000';
          ectx.fillRect(x, y + wh / 2 - 3, ww, 6);
          ectx.fillRect(x + ww / 2 - 3, y, 6, wh);
        }
      }
    return { map: toTexture(c, true, true), normalMap: toTexture(e, true, true) };
  });
  return { map: set.map, emissive: set.normalMap! };
}

// ───────────────────────────── nature ─────────────────────────────

/** Draw one leaf of a given shape centered at the origin, pointing along +y, length ~1. */
function leafPath(ctx: CanvasRenderingContext2D, shape: 'maple' | 'oak' | 'oval') {
  ctx.beginPath();
  if (shape === 'maple') {
    // five pointed lobes
    const n = 60;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const lobe = Math.pow(Math.abs(Math.cos(2.5 * (t - Math.PI / 2))), 0.55);
      const rr = 0.42 + 0.58 * lobe * (t > Math.PI * 1.25 && t < Math.PI * 1.75 ? 0.5 : 1);
      const x = Math.cos(t) * rr * 0.55;
      const y = Math.sin(t) * rr * 0.55;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else if (shape === 'oak') {
    const n = 70;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const rr = 1 + 0.22 * Math.sin(t * 7);
      const x = Math.cos(t) * rr * 0.26;
      const y = Math.sin(t) * rr * 0.55;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  } else {
    const n = 48;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2;
      const rr = 1 + 0.05 * Math.sin(t * 22);
      const x = Math.cos(t) * rr * 0.3;
      const y = Math.sin(t) * rr * 0.5 * (Math.sin(t) > 0 ? 1.1 : 0.9);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.closePath();
}

/**
 * Alpha-tested foliage card: a cluster of real leaf shapes with veins, darker
 * leaves deeper in the cluster, and a twig. `palette` = HSL triples.
 */
export function leafCard(seed: number, palette: [number, number, number][], shape: 'maple' | 'oak' | 'oval' = 'maple'): THREE.Texture {
  return cached('leaf' + seed + shape + JSON.stringify(palette), () => {
    const S = 512;
    const r = rng(seed);
    const [c, ctx] = canvas(S);
    ctx.clearRect(0, 0, S, S);
    // twig
    ctx.strokeStyle = 'rgba(70,52,36,1)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(S * 0.1, S * 0.92);
    ctx.quadraticCurveTo(S * 0.45, S * 0.55, S * 0.62, S * 0.2);
    ctx.stroke();
    const count = shape === 'oval' ? 120 : 85;
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < count; i++) {
        const a = r() * Math.PI * 2;
        const d = Math.pow(r(), 0.65) * S * 0.4;
        const x = S / 2 + Math.cos(a) * d;
        const y = S / 2 + Math.sin(a) * d;
        const [h, sat, l] = palette[Math.floor(r() * palette.length)];
        const L = l + (r() - 0.5) * 12 - (pass === 0 ? 9 : 0) - (d / S) * 4;
        const size = (shape === 'oval' ? 34 : 50) * (0.75 + r() * 0.5);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(r() * Math.PI * 2);
        ctx.scale(size, size);
        const g = ctx.createLinearGradient(0, -0.5, 0, 0.5);
        g.addColorStop(0, `hsl(${h + (r() - 0.5) * 10},${sat}%,${L + 6}%)`);
        g.addColorStop(1, `hsl(${h + (r() - 0.5) * 10},${sat}%,${L - 6}%)`);
        ctx.fillStyle = g;
        leafPath(ctx, shape);
        ctx.fill();
        // veins
        ctx.strokeStyle = `hsla(${h},${sat * 0.6}%,${L - 14}%,0.55)`;
        ctx.lineWidth = 0.025;
        ctx.beginPath();
        ctx.moveTo(0, 0.5);
        ctx.lineTo(0, -0.45);
        if (shape === 'maple') {
          for (const ang of [-1.1, -0.5, 0.5, 1.1]) {
            ctx.moveTo(0, 0.05);
            ctx.lineTo(Math.sin(ang) * 0.42, 0.05 - Math.cos(ang) * 0.42);
          }
        } else {
          for (let v = -0.3; v < 0.4; v += 0.15) {
            ctx.moveTo(0, v);
            ctx.lineTo(0.2, v - 0.12);
            ctx.moveTo(0, v);
            ctx.lineTo(-0.2, v - 0.12);
          }
        }
        ctx.stroke();
        ctx.restore();
      }
    const set = { map: toTexture(c, true, false) };
    leafCards.push({ tex: set.map, seed, palette, shape });
    return set;
  }).map;
}

/** Conifer branch card: drooping needle sprays. */
export function needleCard(seed: number): THREE.Texture {
  return cached('needle' + seed, () => {
    const S = 256;
    const r = rng(seed);
    const [c, ctx] = canvas(S);
    ctx.clearRect(0, 0, S, S);
    ctx.lineCap = 'round';
    for (let b = 0; b < 9; b++) {
      const x0 = S / 2 + (r() - 0.5) * 30;
      const y0 = 10 + b * 26;
      const len = (S * 0.48) * (1 - b / 12);
      for (const dir of [-1, 1]) {
        ctx.strokeStyle = `hsl(${130 + r() * 25},${30 + r() * 15}%,${14 + r() * 10}%)`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        const x1 = x0 + dir * len;
        const y1 = y0 + len * 0.35;
        ctx.quadraticCurveTo((x0 + x1) / 2, y0 - 6, x1, y1);
        ctx.stroke();
        for (let n = 0; n < 52; n++) {
          const t = n / 34;
          const px = x0 + (x1 - x0) * t;
          const py = y0 + (y1 - y0) * t * t;
          ctx.strokeStyle = `hsl(${125 + r() * 30},${35 + r() * 20}%,${16 + r() * 16}%)`;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px + (r() - 0.3) * 14 * dir, py + 8 + r() * 14);
          ctx.stroke();
        }
      }
    }
    const set = { map: toTexture(c, true, false) };
    needleCards.push({ tex: set.map, seed });
    return set;
  }).map;
}

/** Bark: deep vertical furrows with lighter ridges and lichen; birch = white with dark lenticels. */
export function bark(kind: 'oak' | 'birch' | 'pine'): PBRSet {
  return cached('bark' + kind, () => {
    const W = 256;
    const H = 512;
    const r = rng(kind.length * 31);
    const [c, ctx] = canvas(W, H);
    const base = kind === 'birch' ? '#e9e5dc' : kind === 'pine' ? '#5b4133' : '#57504a';
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);
    const h = new Float32Array(W * H);
    if (kind === 'birch') {
      for (let i = 0; i < 160; i++) {
        ctx.fillStyle = `rgba(30,28,26,${0.45 + r() * 0.45})`;
        ctx.fillRect(r() * W, r() * H, 8 + r() * 34, 1.5 + r() * 3.5);
      }
      for (let i = 0; i < 25; i++) {
        ctx.fillStyle = 'rgba(40,36,32,0.8)';
        ctx.beginPath();
        ctx.ellipse(r() * W, r() * H, 6 + r() * 10, 4 + r() * 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // ridges and furrows
      for (let x = 0; x < W; x += 4 + r() * 10) {
        const dark = r() < 0.5;
        ctx.strokeStyle = dark ? `rgba(${kind === 'pine' ? '36,22,14' : '22,19,16'},${0.5 + r() * 0.4})` : `rgba(${kind === 'pine' ? '140,96,70' : '140,132,120'},${0.25 + r() * 0.3})`;
        ctx.lineWidth = dark ? 2 + r() * 4 : 3 + r() * 6;
        ctx.beginPath();
        let xx = x;
        ctx.moveTo(xx, 0);
        for (let y = 0; y <= H; y += 24) {
          xx += (r() - 0.5) * 8;
          ctx.lineTo(xx, y);
        }
        ctx.stroke();
      }
      if (kind === 'pine') {
        for (let i = 0; i < 70; i++) {
          ctx.fillStyle = `rgba(${150 + r() * 40},${90 + r() * 30},${60},0.35)`;
          ctx.fillRect(r() * W, r() * H, 14 + r() * 20, 6 + r() * 12);
        }
      } else {
        for (let i = 0; i < 18; i++) {
          ctx.fillStyle = `rgba(${130 + r() * 30},${150 + r() * 30},${110},0.35)`;
          ctx.beginPath();
          ctx.ellipse(r() * W, r() * H, 8 + r() * 18, 6 + r() * 14, r() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    const d = ctx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < W * H; i++) h[i] = d[i * 4] / 255;
    // normal map on a square sample of the height (tiles fine vertically)
    const sq = new Float32Array(W * W);
    for (let i = 0; i < W * W; i++) sq[i] = h[i];
    return { map: toTexture(c, true, true), normalMap: toTexture(heightToNormal(sq, W, 4), false, true) };
  });
}

/** Grass clump card: tapered, curved blades in mixed greens with a few seed heads. */
export function grassCard(): THREE.Texture {
  return cached('grasscard', () => {
    const W = 512;
    const H = 256;
    const r = rng(404);
    const [c, ctx] = canvas(W, H);
    ctx.clearRect(0, 0, W, H);
    // blades bunch toward the middle and get shorter toward the sides, so each card
    // reads as a soft tuft instead of a rectangle; back blades are darker (self-shadowed)
    const blades: { x: number; h: number; lean: number; w: number; dry: boolean; depth: number }[] = [];
    for (let i = 0; i < 300; i++) {
      const u = (r() + r() + r()) / 3 - 0.5; // −0.5..0.5, peaked at the center
      const x = W / 2 + u * (W - 30);
      const edge = Math.abs(u) * 2;
      const h = H * (0.3 + r() * 0.66) * (1 - edge * edge * 0.65);
      blades.push({ x, h, lean: (r() - 0.5) * 80 * (0.5 + edge), w: 2.2 + r() * 2.8, dry: r() < 0.12, depth: r() });
    }
    blades.sort((a, b) => a.depth - b.depth);
    for (const b of blades) {
      const { x, h, lean, w, dry } = b;
      const shade = 0.72 + b.depth * 0.28;
      const g = ctx.createLinearGradient(0, H, 0, H - h);
      const hue = dry ? 50 + r() * 10 : 78 + r() * 34;
      g.addColorStop(0, `hsl(${hue},${dry ? 28 : 40}%,${(dry ? 30 : 20) * shade}%)`);
      g.addColorStop(0.45, `hsl(${hue + 3},${dry ? 34 : 46}%,${(dry ? 44 : 29 + r() * 6) * shade}%)`);
      g.addColorStop(1, `hsl(${hue + 6},${dry ? 40 : 50}%,${(dry ? 60 : 38 + r() * 14) * shade}%)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - w, H);
      ctx.quadraticCurveTo(x + lean * 0.35, H - h * 0.6, x + lean, H - h);
      ctx.quadraticCurveTo(x + lean * 0.35 + w * 0.3, H - h * 0.6, x + w, H);
      ctx.fill();
      if (r() < 0.05) {
        ctx.fillStyle = `hsl(45,35%,${55 + r() * 15}%)`;
        ctx.beginPath();
        ctx.ellipse(x + lean, H - h - 6, 3, 9, lean * 0.01, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const set = { map: toTexture(c, true, false) };
    grassCards.push(set.map);
    return set;
  }).map;
}

/** Soft radial gradient for night-time street light pools on the pavement. */
export function lightPool(): THREE.Texture {
  return cached('pool', () => {
    const S = 256;
    const [c, ctx] = canvas(S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(255,236,205,1)');
    g.addColorStop(0.35, 'rgba(255,226,180,0.55)');
    g.addColorStop(0.7, 'rgba(255,214,160,0.15)');
    g.addColorStop(1, 'rgba(255,210,150,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
    return { map: toTexture(c, true, false) };
  }).map;
}

/** Weathered wood utility pole. */
export function woodPole(): THREE.Texture {
  return cached('woodpole', () => {
    const W = 128;
    const H = 512;
    const r = rng(55);
    const [c, ctx] = canvas(W, H);
    ctx.fillStyle = '#5b4a3c';
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) {
      const x = r() * W;
      ctx.strokeStyle = `rgba(${r() < 0.5 ? '35,28,22' : '120,104,88'},${0.2 + r() * 0.4})`;
      ctx.lineWidth = 1 + r() * 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (r() - 0.5) * 8, H);
      ctx.stroke();
    }
    return { map: toTexture(c, true, true) };
  }).map;
}

/** Speckled alpha for worn road paint (world-space UVs, 1 m tiles). */
export function paintWear(): THREE.Texture {
  return cached('paintwear', () => {
    const S = 256;
    const n = fbm(S, 24, 4, 808, 0.6);
    const fine = fbm(S, 128, 2, 809);
    const [c, ctx] = canvas(S);
    const img = ctx.createImageData(S, S);
    for (let i = 0; i < S * S; i++) {
      const v = n[i] * 0.75 + fine[i] * 0.25;
      const a = v > 0.27 ? 255 : 0;
      img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = a;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return { map: toTexture(c, false, true) };
  }).map;
}

/** Distant tree line silhouette band (wraps around the horizon). */
export function treeline(): THREE.Texture {
  // Mapped onto a 60 m tall band ~300 m away: 256 px ≈ 60 m tall, 2048 px ≈ 296 m wide,
  // so crowns are drawn at real size (hardwoods ~10 m wide, pines ~6 m wide and ~25 m tall).
  return cached('treeline', () => {
    const W = 2048;
    const H = 256;
    const pxX = W / 296;
    const pxY = H / 60;
    const ground = H - 18 * pxY; // the band's foot sits below the hills; the canopy starts here
    const r = rng(1212);
    const [c, ctx] = canvas(W, H);
    ctx.clearRect(0, 0, W, H);
    const FALL = ['#5d5338', '#5a3d2e', '#4f5233', '#625a3a'];
    for (let layer = 0; layer < 3; layer++) {
      let x = -20;
      while (x < W + 20) {
        const pine = r() < 0.3;
        const tint = !pine && r() < 0.3 ? FALL[Math.floor(r() * FALL.length)] : null;
        ctx.fillStyle = tint ?? (layer === 0 ? '#3c4e40' : layer === 1 ? '#324436' : '#2a3a2e');
        const h = (pine ? 20 + r() * 8 : 14 + r() * 8) * pxY - layer * 6;
        const w = (pine ? 5 + r() * 2 : 8 + r() * 6) * pxX;
        ctx.beginPath();
        if (pine) {
          ctx.moveTo(x - w / 2, ground);
          ctx.lineTo(x - w * 0.12, ground - h * 0.85);
          ctx.lineTo(x, ground - h);
          ctx.lineTo(x + w * 0.12, ground - h * 0.85);
          ctx.lineTo(x + w / 2, ground);
        } else {
          // a few overlapping lobes make a rounded, lumpy hardwood crown
          for (let k = 0; k < 4; k++) {
            const lx = x + (r() - 0.5) * w * 0.6;
            const ly = ground - h * (0.55 + r() * 0.25);
            ctx.moveTo(lx + w * 0.4, ly);
            ctx.ellipse(lx, ly, w * (0.32 + r() * 0.12), h * (0.3 + r() * 0.12), 0, 0, Math.PI * 2);
          }
        }
        ctx.fill();
        x += w * (0.45 + r() * 0.25);
      }
      ctx.fillStyle = layer === 0 ? '#3c4e40' : '#2a3a2e';
      ctx.fillRect(0, ground - 4 * pxY, W, H);
    }
    return { map: toTexture(c, true, true) };
  }).map;
}

// ───────────────────── photo vegetation (CC0 leaf, twig and grass atlases) ─────────────────────
// The procedural cards above are drawn first; when the photo atlases load, every card is
// redrawn in place from photographed leaves, recolored to its tree's fall palette (the photo
// keeps its veins and shading), so all trees, shrubs and grass switch over at once.

export interface Atlas {
  img: CanvasImageSource;
  boxes: [number, number, number, number][]; // x, y, w, h in pixels (y from the top)
}
const leafCards: { tex: THREE.Texture; seed: number; palette: [number, number, number][]; shape: 'maple' | 'oak' | 'oval' }[] = [];
const needleCards: { tex: THREE.Texture; seed: number }[] = [];
const grassCards: THREE.Texture[] = [];

/** One photo leaf, cut out, optionally clipped to a maple/oak outline, recolored to `hsl`. */
function photoLeaf(atlas: Atlas, box: [number, number, number, number], hsl: [number, number, number], shape: 'maple' | 'oak' | 'oval', S = 144) {
  const [x, y, w, h] = box;
  const [base, bctx] = canvas(S);
  bctx.clearRect(0, 0, S, S);
  if (shape === 'oval') {
    const k = (S * 0.96) / Math.max(w, h);
    bctx.drawImage(atlas.img, x, y, w, h, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k);
  } else {
    // a lobed outline filled with real leaf surface (veins, mottling, light and shade)
    bctx.save();
    bctx.translate(S / 2, S / 2);
    bctx.rotate(Math.PI);
    bctx.scale(S * 0.88, S * 0.88);
    leafPath(bctx, shape);
    bctx.restore();
    bctx.save();
    bctx.clip();
    bctx.drawImage(atlas.img, x + w * 0.08, y + h * 0.06, w * 0.84, h * 0.8, 0, 0, S, S);
    bctx.restore();
  }
  const [c, ctx] = canvas(S);
  ctx.clearRect(0, 0, S, S);
  ctx.drawImage(base, 0, 0);
  // hue and saturation from the palette, luminance from the photo
  ctx.globalCompositeOperation = 'color';
  ctx.fillStyle = `hsl(${hsl[0]},${Math.min(100, hsl[1] * 1.05)}%,50%)`;
  ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(base, 0, 0);
  // overall lightness toward the palette's
  const k = hsl[2] / 46;
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = k < 1 ? `rgba(0,0,0,${Math.min(0.85, (1 - k) * 1.05)})` : `rgba(255,255,255,${Math.min(0.45, (k - 1) * 0.9)})`;
  ctx.fillRect(0, 0, S, S);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

/** Redraw all leaf, needle and grass cards from photo atlases. */
export function redrawVegetation(a: { round: Atlas; long: Atlas; fir: Atlas; grass: Atlas }) {
  for (const card of leafCards) {
    const c = card.tex.image as HTMLCanvasElement;
    const S = c.width;
    const ctx = c.getContext('2d')!;
    const r = rng(card.seed * 13 + 7);
    ctx.clearRect(0, 0, S, S);
    ctx.strokeStyle = 'rgba(64,48,34,1)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(S * 0.1, S * 0.92);
    ctx.quadraticCurveTo(S * 0.45, S * 0.55, S * 0.62, S * 0.2);
    ctx.stroke();
    // a small set of recolored photo leaves per card, reused many times
    const atlas = card.shape === 'oval' ? a.long : a.round;
    const sprites: HTMLCanvasElement[] = [];
    for (const hsl of card.palette)
      for (let i = 0; i < 4; i++) {
        const jitter: [number, number, number] = [hsl[0] + (r() - 0.5) * 10, hsl[1], hsl[2] + (r() - 0.5) * 10];
        sprites.push(photoLeaf(atlas, atlas.boxes[Math.floor(r() * atlas.boxes.length)], jitter, card.shape));
      }
    const count = card.shape === 'oval' ? 105 : 80;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < count; i++) {
        const ang = r() * Math.PI * 2;
        const d = Math.pow(r(), 0.65) * S * 0.4;
        const size = (card.shape === 'oval' ? 46 : 58) * (0.75 + r() * 0.5);
        ctx.save();
        ctx.translate(S / 2 + Math.cos(ang) * d, S / 2 + Math.sin(ang) * d);
        ctx.rotate(r() * Math.PI * 2);
        ctx.drawImage(sprites[Math.floor(r() * sprites.length)], -size / 2, -size / 2, size, size);
        ctx.restore();
      }
      if (pass === 0) {
        // leaves deeper in the cluster are in shade
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(0, 0, S, S);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    card.tex.needsUpdate = true;
  }

  for (const card of needleCards) {
    const c = card.tex.image as HTMLCanvasElement;
    const S = c.width;
    const ctx = c.getContext('2d')!;
    const r = rng(card.seed * 5 + 3);
    ctx.clearRect(0, 0, S, S);
    // fir twigs hang off both sides of a central stem, shorter toward the bottom, overlapping
    // densely so a bough reads as a solid mass of needles
    for (let b = 0; b < 15; b++) {
      const y0 = 6 + b * 16;
      const len = S * 0.68 * (1 - b / 19);
      for (const dir of [-1, 1]) {
        const box = a.fir.boxes[Math.floor(r() * a.fir.boxes.length)];
        const k = len / Math.max(box[2], box[3]);
        ctx.save();
        ctx.translate(S / 2 + (r() - 0.5) * 16, y0);
        ctx.rotate(dir * (1.75 + r() * 0.35)); // twig tips point outward and droop
        ctx.drawImage(a.fir.img, box[0], box[1], box[2], box[3], (-box[2] * k) / 2, -box[3] * k, box[2] * k, box[3] * k);
        ctx.restore();
      }
    }
    // eastern white pine and fir needles read darker and bluer than the photo's spruce green
    ctx.globalCompositeOperation = 'source-atop';
    ctx.fillStyle = 'rgba(8,22,18,0.28)';
    ctx.fillRect(0, 0, S, S);
    ctx.globalCompositeOperation = 'source-over';
    card.tex.needsUpdate = true;
  }

  for (const tex of grassCards) {
    const c = tex.image as HTMLCanvasElement;
    const W = c.width;
    const H = c.height;
    const ctx = c.getContext('2d')!;
    const r = rng(77);
    ctx.clearRect(0, 0, W, H);
    // overlapping photo grass clumps standing on the bottom edge
    for (let i = 0; i < 7; i++) {
      const box = a.grass.boxes[Math.floor(r() * a.grass.boxes.length)];
      const h = H * (0.75 + r() * 0.25);
      const w = (box[2] / box[3]) * h * (0.8 + r() * 0.3);
      const x = (i / 6) * (W - w * 0.6) - w * 0.2 + (r() - 0.5) * 30;
      ctx.drawImage(a.grass.img, box[0], box[1], box[2], box[3], x, H - h, w, h);
    }
    // the photo clumps are cut off flat at the root: fade the bottom so they grow out of the ground
    const fade = ctx.createLinearGradient(0, H, 0, H * 0.86);
    fade.addColorStop(0, 'rgba(0,0,0,1)');
    fade.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = fade;
    ctx.fillRect(0, H * 0.86, W, H * 0.14);
    ctx.globalCompositeOperation = 'source-over';
    tex.needsUpdate = true;
  }
}
