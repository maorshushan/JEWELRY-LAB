import * as THREE from "three";

/**
 * Procedural, seamlessly tiling textures for inlay materials (wood grain, opal play-of-colour,
 * malachite bands, turquoise matrix, lapis with pyrite, carbon twill, meteorite etch).
 * Everything is periodic over the tile, so it repeats along the band without seams.
 * Textures are tinted from the inlay's colour, so a custom colour still drives the look.
 */

export type InlayPattern = "wood" | "opal" | "malachite" | "turquoise" | "lapis" | "carbon" | "meteorite";

const SIZE = 512;

// ---- periodic noise --------------------------------------------------------------------------

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = (t: number) => t * t * (3 - 2 * t);
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Fractal periodic noise, roughly 0..1. Periods can differ in x and y for stretched grain. */
function fbm(x: number, y: number, px: number, py: number, seed: number, oct = 4) {
  let s = 0, amp = 0.5, norm = 0;
  for (let o = 0; o < oct; o++) {
    s += amp * vnoiseXY(x, y, px << o, py << o, seed + o * 17);
    norm += amp;
    amp *= 0.5;
  }
  return s / norm;
}
function vnoiseXY(x: number, y: number, px: number, py: number, seed: number) {
  const fx = x * px, fy = y * py;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  const tx = fade(fx - ix), ty = fade(fy - iy);
  const x0 = mod(ix, px), x1 = mod(ix + 1, px), y0 = mod(iy, py), y1 = mod(iy + 1, py);
  const a = hash(x0, y0, seed), b = hash(x1, y0, seed), c = hash(x0, y1, seed), d = hash(x1, y1, seed);
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/** Periodic Worley: distances to the nearest two jittered points of an n×n cell grid, plus the cell id. */
function worley(x: number, y: number, n: number, seed: number) {
  const fx = x * n, fy = y * n;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i, cy = iy + j;
      const wx = mod(cx, n), wy = mod(cy, n);
      const px = cx + hash(wx, wy, seed), py = cy + hash(wx, wy, seed + 7);
      const d = Math.hypot(px - fx, py - fy);
      if (d < d1) { d2 = d1; d1 = d; id = wx * 131 + wy; }
      else if (d < d2) d2 = d;
    }
  return { d1, d2, id };
}

// ---- colour helpers -------------------------------------------------------------------------

type RGB = [number, number, number];
const toRGB = (c: THREE.Color): RGB => {
  const s = c.clone().convertLinearToSRGB();
  return [s.r, s.g, s.b];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
function hsl(h: number, s: number, l: number): RGB {
  const c = new THREE.Color().setHSL(mod(h, 1), s, l);
  return [c.r, c.g, c.b];
}
const luma = (c: RGB) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

// ---- patterns: (x, y) in [0,1) tile space -> sRGB --------------------------------------------

type Shader = (x: number, y: number) => RGB;

function woodShader(base: RGB): Shader {
  // grain runs along x (along the band): growth rings cut lengthwise, so they show as long,
  // wavering stripes of uneven width, with pores and fine streaks along the grain
  const light = mix(base, [1, 0.84, 0.62], 0.4);
  const dark = scale(base, 0.42);
  return (x, y) => {
    const warp = fbm(x, y, 2, 2, 11, 5) * 1.6 + fbm(x, y, 1, 1, 23, 3) * 1.2;
    const rings = y * 5 + warp;
    const ri = Math.floor(rings), f = rings - ri;
    const width = 0.55 + 0.35 * hash(mod(ri, 64), 0, 5); // each ring has its own latewood width
    const late = smooth(width, Math.min(0.98, width + 0.12), f) * (1 - smooth(0.96, 1, f));
    let c = mix(light, base, smooth(0, width, f) * 0.85);
    c = mix(c, dark, late * 0.8);
    const streak = fbm(x, y, 6, 120, 37, 4);
    c = scale(c, 0.78 + 0.4 * streak);
    const pore = vnoiseXY(x, y, 260, 40, 41);
    if (pore > 0.84) c = scale(c, 0.72);
    // a soft figure that catches light differently along the board
    c = scale(c, 0.92 + 0.16 * fbm(x, y, 3, 2, 57, 3));
    return c;
  };
}

function opalShader(base: RGB): Shader {
  // play of colour: a dense mosaic of spectral flashes. Each grain has its own hue that shifts
  // across it, its brightness fades in and out, and small pinfire flecks sit between them.
  const dark = luma(base) < 0.35;
  const sat = dark ? 0.95 : 0.8, lit = dark ? 0.52 : 0.66;
  const flake = (x: number, y: number, n: number, seed: number) => {
    const wx = x + (fbm(x, y, 4, 4, seed, 3) - 0.5) * 0.18;
    const wy = y + (fbm(x, y, 4, 4, seed + 3, 3) - 0.5) * 0.18;
    const w = worley(wx, wy, n, seed);
    const dir = hash(w.id, 4, seed) * Math.PI * 2;
    const grad = (Math.cos(dir) * wx + Math.sin(dir) * wy) * n * 0.6;
    const hue = hash(w.id, 1, seed) + grad * 0.25;
    const edge = smooth(0.0, 0.18, w.d2 - w.d1);
    return { hue, edge, on: hash(w.id, 2, seed) };
  };
  return (x, y) => {
    const body = mix(base, dark ? [0.01, 0.02, 0.05] : [0.97, 0.97, 0.98], 0.35 + 0.3 * fbm(x, y, 4, 4, 51, 3));
    const big = flake(x, y, 9, 3);
    const small = flake(x, y, 23, 17);
    const glow = 0.45 + 0.55 * smooth(0.3, 0.7, fbm(x, y, 5, 5, 29, 4));
    const fBig = smooth(0.15, 0.55, big.on) * big.edge * glow;
    const fSmall = smooth(0.55, 0.85, small.on) * small.edge;
    let c = mix(body, hsl(big.hue, sat, lit), clamp01(fBig * (dark ? 1 : 0.8)));
    c = mix(c, hsl(small.hue, sat, lit + 0.05), clamp01(fSmall * (1 - fBig) * 0.9));
    return c;
  };
}

function malachiteShader(base: RGB): Shader {
  // banded growth around a few centres, bands of uneven width, strongly warped
  const light = mix(base, [0.5, 0.95, 0.7], 0.5);
  const deep = scale(base, 0.3);
  return (x, y) => {
    const wx = x + (fbm(x, y, 2, 2, 3, 4) - 0.5) * 0.45;
    const wy = y + (fbm(x, y, 2, 2, 5, 4) - 0.5) * 0.45;
    const w = worley(wx, wy, 2, 19);
    const band = w.d1 * 7 + fbm(x, y, 3, 3, 7, 4) * 1.5;
    const bi = Math.floor(band), f = band - bi;
    const level = 0.35 + 0.65 * hash(mod(bi, 64), 1, 9);
    const t = smooth(0.1, 0.5, f) * (1 - smooth(0.75, 1, f));
    const fine = 0.85 + 0.15 * Math.sin((band * 6 + fbm(x, y, 8, 8, 2, 2)) * Math.PI * 2);
    return scale(mix(deep, light, t * level), fine);
  };
}

function turquoiseShader(base: RGB): Shader {
  const matrix: RGB = [0.22, 0.18, 0.13];
  return (x, y) => {
    const wx = x + (fbm(x, y, 4, 4, 2, 3) - 0.5) * 0.06;
    const wy = y + (fbm(x, y, 4, 4, 4, 3) - 0.5) * 0.06;
    const w = worley(wx, wy, 6, 31);
    const vein = 1 - smooth(0.0, 0.035 + 0.03 * fbm(x, y, 8, 8, 6, 2), w.d2 - w.d1);
    const body = mix(scale(base, 0.85), mix(base, [0.75, 0.95, 0.9], 0.25), fbm(x, y, 5, 5, 8, 4));
    return mix(body, matrix, vein * 0.85);
  };
}

function lapisShader(base: RGB): Shader {
  const pyrite: RGB = [0.95, 0.78, 0.36];
  const calcite: RGB = [0.78, 0.82, 0.9];
  return (x, y) => {
    const n = fbm(x, y, 5, 5, 12, 4);
    let c = mix(scale(base, 0.7), mix(base, [0.35, 0.5, 1], 0.25), n);
    const cal = smooth(0.68, 0.82, fbm(x, y, 3, 3, 44, 4));
    c = mix(c, calcite, cal * 0.45);
    const w = worley(x, y, 22, 61);
    if (w.d1 < 0.13 && hash(w.id, 3, 5) > 0.72) c = mix(c, pyrite, 0.9);
    return c;
  };
}

function carbonShader(base: RGB): Shader {
  // 2×2 twill: tows alternate direction in a diagonal step pattern
  const N = 24;
  return (x, y) => {
    const u = x * N, v = y * N;
    const cu = Math.floor(u), cv = Math.floor(v);
    const horiz = mod(cu + cv, 4) < 2;
    const along = horiz ? v - cv : u - cu;
    const across = horiz ? u - cu : v - cv;
    const tow = 0.55 + 0.45 * Math.sin(along * Math.PI);
    const fibres = 0.9 + 0.1 * Math.sin(across * Math.PI * 18 + (horiz ? 1 : 2));
    const sheen = horiz ? 1.35 : 0.8;
    return scale(mix(base, [0.32, 0.33, 0.36], 0.35), tow * fibres * sheen);
  };
}

function meteoriteShader(base: RGB): Shader {
  // Widmanstätten pattern: three families of long, thin interleaved plates crossing at steep
  // angles, broken up so they don't read as a grid. Integer wave vectors keep it periodic.
  const dirs: [number, number][] = [[11, 3], [-3, 11], [8, -9]];
  const light = mix(base, [1, 1, 1], 0.3), dark = scale(base, 0.6);
  return (x, y) => {
    let t = 0;
    dirs.forEach(([a, b], k) => {
      const ph = a * x + b * y + fbm(x, y, 5, 5, 70 + k, 4) * 1.3;
      const s = Math.abs(Math.sin(ph * Math.PI * 2));
      // each family only shows in patches
      const patch = smooth(0.35, 0.65, fbm(x, y, 3, 3, 80 + k, 3));
      t = Math.max(t, smooth(0.8, 0.97, s) * patch);
    });
    const grain = fbm(x, y, 40, 40, 90, 2);
    return mix(dark, light, clamp01(0.25 + t * 0.6 + grain * 0.2));
  };
}

const SHADERS: Record<InlayPattern, (base: RGB) => Shader> = {
  wood: woodShader,
  opal: opalShader,
  malachite: malachiteShader,
  turquoise: turquoiseShader,
  lapis: lapisShader,
  carbon: carbonShader,
  meteorite: meteoriteShader,
};

/** How big one tile is on the piece, in mm (along, across). */
export const PATTERN_TILE: Record<InlayPattern, [number, number]> = {
  wood: [36, 12],
  opal: [14, 14],
  malachite: [18, 18],
  turquoise: [14, 14],
  lapis: [14, 14],
  carbon: [16, 16],
  meteorite: [20, 20],
};

const cache = new Map<string, THREE.CanvasTexture>();

/** Build (or reuse) the colour texture for a pattern tinted from `color`. */
export function patternTexture(pattern: InlayPattern, color: THREE.Color, seed = 0): THREE.CanvasTexture {
  const key = pattern + color.getHexString() + seed;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(SIZE, SIZE);
  const shade = SHADERS[pattern](toRGB(color));
  const off = seed * 0.37;
  for (let py = 0; py < SIZE; py++)
    for (let px = 0; px < SIZE; px++) {
      const c = shade(mod(px / SIZE + off, 1), py / SIZE);
      const o = (py * SIZE + px) * 4;
      img.data[o] = clamp01(c[0]) * 255;
      img.data[o + 1] = clamp01(c[1]) * 255;
      img.data[o + 2] = clamp01(c[2]) * 255;
      img.data[o + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  if (cache.size > 24) {
    const first = cache.keys().next().value as string;
    cache.get(first)?.dispose();
    cache.delete(first);
  }
  cache.set(key, tex);
  return tex;
}
