// Stamp shapes: a binary mask (from a glyph, text, a drawing or an uploaded image)
// turned into a signed distance field, so the stamp edge can be bevelled smoothly
// at any mesh resolution instead of aliasing into stair steps.
import { deflateSync, inflateSync } from "fflate";

/** Side of a stored custom mask, in pixels. */
export const MASK_SIZE = 384;

/** A square signed distance field: positive inside, in units of the stamp size (0..1 across). */
export interface StampSDF {
  size: number;
  data: Float32Array;
}

export const STAMP_GLYPHS: { value: string; label: string }[] = [
  { value: "♥", label: "Heart" }, { value: "★", label: "Star" }, { value: "☾", label: "Moon" },
  { value: "✦", label: "Sparkle" }, { value: "✿", label: "Flower" }, { value: "⚡", label: "Bolt" },
  { value: "♛", label: "Crown" }, { value: "∞", label: "Infinity" }, { value: "☯", label: "Yin-yang" },
  { value: "⚓", label: "Anchor" }, { value: "✝", label: "Cross" }, { value: "☮", label: "Peace" },
  { value: "●", label: "Dot" }, { value: "■", label: "Square" }, { value: "▲", label: "Triangle" },
];

// ---------- mask encoding (1 bit per pixel, deflated, base64) ----------

const PREFIX = "m1:";

export function encodeMask(bits: Uint8Array, size = MASK_SIZE): string {
  const packed = new Uint8Array(Math.ceil((size * size) / 8));
  for (let i = 0; i < size * size; i++) if (bits[i]) packed[i >> 3] |= 1 << (i & 7);
  const z = deflateSync(packed, { level: 9 });
  let s = "";
  for (let i = 0; i < z.length; i++) s += String.fromCharCode(z[i]);
  return PREFIX + size + ":" + btoa(s);
}

export function decodeMask(str: string): { size: number; bits: Uint8Array } | null {
  if (!str || !str.startsWith(PREFIX)) return null;
  try {
    const [sz, b64] = str.slice(PREFIX.length).split(":");
    const size = Number(sz);
    if (!(size > 8 && size <= 1024)) return null;
    const bin = atob(b64);
    const z = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) z[i] = bin.charCodeAt(i);
    const packed = inflateSync(z);
    const bits = new Uint8Array(size * size);
    for (let i = 0; i < size * size; i++) bits[i] = (packed[i >> 3] >> (i & 7)) & 1;
    return { size, bits };
  } catch {
    return null;
  }
}

export function maskIsEmpty(bits: Uint8Array) {
  for (let i = 0; i < bits.length; i++) if (bits[i]) return false;
  return true;
}

// ---------- glyph / text rendering ----------

export const SYMBOL_FONTS = `"Segoe UI Symbol","Noto Sans Symbols 2","Noto Sans Symbols","Apple Symbols","DejaVu Sans",system-ui,sans-serif`;

/** Render a glyph or short text to a binary mask (white text on transparent, coverage from alpha). */
export function glyphMask(glyph: string, bold: boolean, S = 512): Uint8Array | null {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#fff";
  const weight = bold ? "800" : "500";
  const len = [...glyph].length;
  let fontPx = len <= 1 ? S * 0.82 : (S * 1.45) / len;
  g.font = `${weight} ${fontPx}px ${SYMBOL_FONTS}`;
  const m = g.measureText(glyph);
  if (m.width > S * 0.9) {
    fontPx *= (S * 0.9) / m.width;
    g.font = `${weight} ${fontPx}px ${SYMBOL_FONTS}`;
  }
  g.fillText(glyph, S / 2, S / 2 + fontPx * 0.04);
  const img = g.getImageData(0, 0, S, S).data;
  const bits = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) bits[i] = img[i * 4 + 3] >= 128 ? 1 : 0;
  return bits;
}

// ---------- signed distance field ----------

// 1D squared distance transform (Felzenszwalb & Huttenlocher).
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** Squared euclidean distance from each pixel to the nearest pixel where `target(i)` is true. */
function edt2d(S: number, target: (i: number) => boolean): Float64Array {
  const INF = 1e20;
  const grid = new Float64Array(S * S);
  for (let i = 0; i < S * S; i++) grid[i] = target(i) ? 0 : INF;
  const f = new Float64Array(S), d = new Float64Array(S), z = new Float64Array(S + 1);
  const v = new Int32Array(S);
  for (let x = 0; x < S; x++) {
    for (let y = 0; y < S; y++) f[y] = grid[y * S + x];
    edt1d(f, S, d, v, z);
    for (let y = 0; y < S; y++) grid[y * S + x] = d[y];
  }
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) f[x] = grid[y * S + x];
    edt1d(f, S, d, v, z);
    for (let x = 0; x < S; x++) grid[y * S + x] = d[x];
  }
  return grid;
}

export function maskToSDF(bits: Uint8Array, S: number): StampSDF {
  const toIn = edt2d(S, (i) => bits[i] === 1);
  const toOut = edt2d(S, (i) => bits[i] === 0);
  const data = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) {
    // half a pixel puts the zero contour on the pixel boundary
    data[i] = (bits[i] ? Math.sqrt(toOut[i]) - 0.5 : -(Math.sqrt(toIn[i]) - 0.5)) / S;
  }
  return { size: S, data };
}

/** Bilinear sample at (u, v) in 0..1. Outside the square it continues as "outside". */
export function sampleSDF(m: StampSDF, u: number, v: number) {
  const S = m.size;
  const x = u * S - 0.5, y = v * S - 0.5;
  const cx = Math.min(S - 1.001, Math.max(0, x)), cy = Math.min(S - 1.001, Math.max(0, y));
  const x0 = Math.floor(cx), y0 = Math.floor(cy), tx = cx - x0, ty = cy - y0;
  const d = m.data;
  const a = d[y0 * S + x0], b = d[y0 * S + x0 + 1], c = d[(y0 + 1) * S + x0], e = d[(y0 + 1) * S + x0 + 1];
  let r = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + e * tx) * ty;
  // beyond the edge of the map, keep getting further from the shape
  const ox = Math.max(0, Math.abs(x - cx) - 0.001), oy = Math.max(0, Math.abs(y - cy) - 0.001);
  if (ox || oy) r -= Math.hypot(ox, oy) / S;
  return r;
}

// ---------- cache ----------

const cache = new Map<string, StampSDF | null>();

/** SDF for a glyph / text (`source` = the text) or a stored custom mask (`source` = "m1:…"). */
export function stampSDF(source: string, bold: boolean): StampSDF | null {
  const key = source.startsWith(PREFIX) ? source : source + "|" + bold;
  if (cache.has(key)) return cache.get(key)!;
  let out: StampSDF | null = null;
  if (source.startsWith(PREFIX)) {
    const m = decodeMask(source);
    if (m && !maskIsEmpty(m.bits)) out = maskToSDF(m.bits, m.size);
  } else {
    if (typeof document === "undefined") return null;
    const bits = glyphMask(source, bold);
    if (bits && !maskIsEmpty(bits)) out = maskToSDF(bits, 512);
  }
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
  cache.set(key, out);
  return out;
}

// ---------- helpers for the UI ----------

/** Draw a mask as dark ink on transparent into a new canvas of the given size, for previews. */
export function maskToDataURL(bits: Uint8Array, S: number, color = "#2a2a2d", out = 96): string {
  if (typeof document === "undefined") return "";
  const src = document.createElement("canvas");
  src.width = src.height = S;
  const g = src.getContext("2d")!;
  const img = g.createImageData(S, S);
  const [r, gg, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < S * S; i++) {
    if (!bits[i]) continue;
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = gg;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const dst = document.createElement("canvas");
  dst.width = dst.height = out;
  const dg = dst.getContext("2d")!;
  dg.imageSmoothingQuality = "high";
  dg.drawImage(src, 0, 0, out, out);
  return dst.toDataURL("image/png");
}

/** Otsu's threshold for a 0..255 luminance histogram. */
export function otsu(lum: Uint8Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < lum.length; i++) hist[lum[i]]++;
  const total = lum.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, th = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      th = t;
    }
  }
  return th + 0.5;
}
