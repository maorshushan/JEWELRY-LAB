import type { ParamValue, ShapeParams } from "../types";
import { mulberry32, simplex, smoothstep, worley } from "./noise";
import { sampleSDF, stampSDF } from "./stampMask";

export interface RingCtx {
  NU: number;
  NV: number;
  R: number; // inner radius
  theta: Float32Array; // per column
  phi: Float32Array; // per row
  thick: Float32Array; // per column
  wid: Float32Array; // per column
  prof: Float32Array; // normalised profile (x, z) per row
  base: Float32Array; // undeformed positions
  baseN: Float32Array; // undeformed normals
  mask: Float32Array; // 1 = outer surface, 0 = finger side (when protected)
  pos: Float32Array; // working positions
  time: number;
  shape: ShapeParams;
  /** set for pendants and studs: a solid plate W × H mm, T thick at the edge, facing +Z */
  plate?: { W: number; H: number; T: number; faceRows: number };
  /** the design's stones (where they sit), for filters that shape the band around them */
  stones?: { u: number; v: number; size: number }[];
  normals(): Float32Array; // normals of the current positions
  touch(): void; // mark positions changed
}

export type ParamDef = (
  | { key: string; label: string; type: "range"; min: number; max: number; step: number; default: number; unit?: string }
  | { key: string; label: string; type: "toggle"; default: boolean }
  | { key: string; label: string; type: "select"; options: { value: string; label: string }[]; default: string }
  | { key: string; label: string; type: "seed"; default: number }
  | { key: string; label: string; type: "text"; default: string; showIf?: [string, string] }
  | { key: string; label: string; type: "stamp-source"; default: string; maskKey: string; textKey: string }
  | { key: string; label: string; type: "hidden"; default: string }
) & { /** shown only on band pieces (rings, bracelets, hoops) or only on plates (pendants, studs) */ only?: "band" | "plate" };

export type Params = Record<string, ParamValue>;

export interface FilterDef {
  type: string;
  name: string;
  icon: string;
  blurb: string;
  params: ParamDef[];
  animated?: boolean; // reacts to time
  plate?: boolean; // also works on pendants and studs (a solid plate)
  apply(ctx: RingCtx, p: Params, region: Float32Array): void;
}

const num = (p: Params, k: string) => Number(p[k]);
const TAU = Math.PI * 2;
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export const REGION_PARAMS: ParamDef[] = [
  { key: "regionCenter", label: "Region center", type: "range", min: 0, max: 360, step: 1, default: 90, unit: "°" },
  { key: "regionSpan", label: "Region span", type: "range", min: 10, max: 360, step: 1, default: 360, unit: "°" },
  { key: "regionFeather", label: "Region softness", type: "range", min: 0, max: 180, step: 1, default: 40, unit: "°" },
  { key: "regionAcross", label: "Across the band", type: "select", default: "all", only: "band", options: [
    { value: "all", label: "Whole width" }, { value: "centre", label: "Centre strip" }, { value: "edges", label: "Both edges" },
    { value: "front", label: "Front edge" }, { value: "back", label: "Back edge" },
  ] },
  { key: "regionAcrossWidth", label: "Strip width", type: "range", min: 0.05, max: 1, step: 0.01, default: 0.35, only: "band" },
];

/**
 * Per-row weight for the part of the band's width a filter acts on (rows go round the cross-section:
 * phi 0 = middle of the outside, ±90° = the edges). Null when the filter covers the whole width.
 */
export function acrossWeights(ctx: { NV: number; phi: Float32Array }, p: Params) {
  const mode = String(p.regionAcross ?? "all");
  if (mode === "all") return null;
  const w = Math.min(1, Math.max(0.02, Number(p.regionAcrossWidth ?? 0.35)));
  const half = Math.PI / 2, soft = 0.12;
  const out = new Float32Array(ctx.NV);
  for (let j = 0; j < ctx.NV; j++) {
    const a = Math.atan2(Math.sin(ctx.phi[j]), Math.cos(ctx.phi[j]));
    const d = Math.abs(a);
    let v: number;
    if (mode === "centre") v = 1 - smoothstep(w * half - soft / 2, w * half + soft / 2, d);
    else {
      // from (1 - w) of the way out, over the corner and a little down the side
      v = smoothstep((1 - w) * half - soft / 2, (1 - w) * half + soft / 2, d) * (1 - smoothstep(half + 0.35, half + 0.6, d));
      if (mode === "front" && a < 0) v = 0;
      if (mode === "back" && a > 0) v = 0;
    }
    out[j] = v;
  }
  return out;
}

/** Per-column weight for the angular region a filter acts on. 90° = top of the ring. */
export function regionWeights(ctx: { NU: number; theta: Float32Array }, p: Params) {
  const w = new Float32Array(ctx.NU);
  const span = num(p, "regionSpan") ?? 360;
  if (!(span < 359.5)) {
    w.fill(1);
    return w;
  }
  const c = (num(p, "regionCenter") * Math.PI) / 180;
  const half = (span * Math.PI) / 360;
  const f = Math.max(0.001, (num(p, "regionFeather") * Math.PI) / 180);
  for (let i = 0; i < ctx.NU; i++) {
    const d = Math.abs(wrapAngle(ctx.theta[i] - c));
    w[i] = 1 - smoothstep(half - f / 2, half + f / 2, d);
  }
  return w;
}

/** Displace along the current normal by d(i, j, k) * mask * region. */
function displace(ctx: RingCtx, region: Float32Array, fn: (i: number, j: number, k: number) => number) {
  const N = ctx.normals();
  const { NU, NV, pos, mask } = ctx;
  for (let i = 0; i < NU; i++) {
    const rw = region[i];
    if (rw <= 0) continue;
    for (let j = 0; j < NV; j++) {
      const k = i * NV + j;
      const w = rw * mask[k];
      if (w <= 0) continue;
      const d = fn(i, j, k) * w;
      if (d === 0) continue;
      const q = k * 3;
      pos[q] += N[q] * d;
      pos[q + 1] += N[q + 1] * d;
      pos[q + 2] += N[q + 2] * d;
    }
  }
  ctx.touch();
}

/** How much a plate vertex belongs to the chosen face (front, back or both), from its undeformed normal. */
function plateSide(ctx: RingCtx, k: number, side: string) {
  const nz = ctx.baseN[k * 3 + 2];
  if (side === "front") return smoothstep(0.35, 0.75, nz);
  if (side === "back") return smoothstep(0.35, 0.75, -nz);
  return smoothstep(0.35, 0.75, Math.abs(nz));
}
const PLATE_SIDE: ParamDef = { key: "side", label: "Side", type: "select", default: "front", only: "plate", options: [
  { value: "front", label: "Front" }, { value: "back", label: "Back" }, { value: "both", label: "Front and back" },
] };

/** Arc-length and axial surface coordinates (mm) for pattern style filters. */
function surfaceCoords(ctx: RingCtx, i: number, j: number) {
  const C = TAU * (ctx.R + ctx.shape.thickness * 0.75);
  return { s: (ctx.theta[i] / TAU) * C, z: ctx.prof[j * 2 + 1] * ctx.wid[i] * 0.5, C };
}

export const FILTERS: Record<string, FilterDef> = {
  stamp: {
    type: "stamp",
    name: "Stamp",
    icon: "St",
    blurb: "Press a symbol, your own text, a drawing or an image into the metal (debossed) or raise it (embossed). Use it once or repeat it around the ring.",
    plate: true,
    params: [
      { key: "glyph", label: "Stamp", type: "stamp-source", default: "♥", maskKey: "mask", textKey: "text" },
      { key: "mask", label: "Custom shape", type: "hidden", default: "" },
      { key: "text", label: "Text", type: "text", default: "AB", showIf: ["glyph", "text"] },
      { key: "size", label: "Size", type: "range", min: 1, max: 16, step: 0.1, default: 5, unit: "mm" },
      { key: "depth", label: "Depth (− deboss / + emboss)", type: "range", min: -1, max: 1, step: 0.01, default: -0.3, unit: "mm" },
      { key: "side", label: "Side", type: "select", default: "front", only: "plate", options: [
        { value: "front", label: "Front" }, { value: "back", label: "Back (engraving)" },
      ] },
      { key: "angle", label: "Position around", type: "range", min: 0, max: 360, step: 1, default: 90, unit: "°", only: "band" },
      { key: "across", label: "Position across", type: "range", min: -0.5, max: 0.5, step: 0.01, default: 0, only: "band" },
      { key: "offsetX", label: "Left / right", type: "range", min: -0.5, max: 0.5, step: 0.01, default: 0, only: "plate" },
      { key: "offsetY", label: "Up / down", type: "range", min: -0.5, max: 0.5, step: 0.01, default: 0, only: "plate" },
      { key: "rotation", label: "Rotation", type: "range", min: -180, max: 180, step: 1, default: 0, unit: "°" },
      { key: "repeat", label: "Copies along the piece", type: "range", min: 1, max: 40, step: 1, default: 1, only: "band" },
      { key: "spread", label: "Spread copies over", type: "range", min: 10, max: 360, step: 1, default: 360, unit: "°", only: "band" },
      { key: "radial", label: "Copies around the middle", type: "range", min: 1, max: 24, step: 1, default: 1, only: "plate" },
      { key: "mirror", label: "Mirror copy (symmetric)", type: "toggle", default: false },
      { key: "soft", label: "Edge softness", type: "range", min: 0, max: 1, step: 0.01, default: 0.25 },
      { key: "bold", label: "Bold", type: "toggle", default: true },
    ],
    apply(ctx, p, region) {
      const kind = String(p.glyph);
      const source = kind === "text" ? String(p.text || "").trim() : kind === "custom" ? String(p.mask || "") : kind;
      if (!source) return;
      const sdf = stampSDF(source, !!p.bold);
      if (!sdf) return;
      const size = Math.max(0.1, num(p, "size")), depth = num(p, "depth"), rep = Math.max(1, Math.round(num(p, "repeat")));
      const softW = size * (0.006 + num(p, "soft") * 0.12);
      const { NU, NV, base, mask } = ctx;
      const gap = (a: number, b: number) => Math.hypot(base[a * 3] - base[b * 3], base[a * 3 + 1] - base[b * 3 + 1], base[a * 3 + 2] - base[b * 3 + 2]);
      const rot = (num(p, "rotation") * Math.PI) / 180;
      const cr = Math.cos(rot), sr = Math.sin(rot);
      const mirror = !!p.mirror;
      /** Signed distance (mm, + inside the stamp) at local stamp coordinates in mm. */
      const at = (lx: number, ly: number) => {
        const x = (lx * cr + ly * sr) / size, y = (-lx * sr + ly * cr) / size;
        if (Math.abs(x) > 0.75 || Math.abs(y) > 0.75) return -size;
        return sampleSDF(sdf, x + 0.5, 0.5 - y) * size;
      };
      const n = NU * NV;
      const D = new Float32Array(n).fill(-1e9);
      const cell = new Float32Array(n);
      const plate = ctx.plate;
      const back = plate && p.side === "back";
      const ox = plate ? num(p, "offsetX") * plate.W : 0, oy = plate ? num(p, "offsetY") * plate.H : 0;
      const radial = plate ? Math.max(1, Math.round(num(p, "radial") || 1)) : 1;
      const a0 = (num(p, "angle") * Math.PI) / 180;
      const across = num(p, "across");
      const spread = (Math.max(1, Math.min(360, num(p, "spread") || 360)) * Math.PI) / 180;
      for (let i = 0; i < NU; i++) {
        if (region[i] <= 0) continue;
        for (let j = 0; j < NV; j++) {
          const k = i * NV + j;
          if (mask[k] <= 0) continue;
          let d: number;
          if (plate) {
            const nz = ctx.baseN[k * 3 + 2] * (back ? -1 : 1);
            if (nz < 0.2) continue;
            // seen from behind, x is mirrored so the engraving reads the right way round
            let px = (back ? -1 : 1) * base[k * 3], py = base[k * 3 + 1];
            if (radial > 1) {
              // fold every copy round the middle onto the first one
              const step = TAU / radial, a = Math.atan2(py, px), r = Math.hypot(px, py);
              const ref = Math.atan2(oy, ox);
              const f = ref + (a - ref) - Math.round((a - ref) / step) * step;
              px = r * Math.cos(f);
              py = r * Math.sin(f);
            }
            d = at(px - ox, py - oy);
            if (mirror) d = Math.max(d, at(-px - ox, py - oy));
          } else {
            const { z, C } = surfaceCoords(ctx, i, j);
            const local = (aRef: number, flip: boolean) => {
              let da = ctx.theta[i] - aRef;
              da = da - Math.round(da / TAU) * TAU;
              if (spread >= TAU - 1e-6) {
                const period = TAU / rep;
                da = da - Math.round(da / period) * period;
              } else if (rep > 1) {
                // copies spread evenly over an arc centred on the position
                const step = spread / rep, mid = (rep - 1) / 2;
                const kk = Math.max(0, Math.min(rep - 1, Math.round(da / step + mid)));
                da -= (kk - mid) * step;
              }
              // around the ring is +s; flip so text reads correctly from outside
              const ls = -(da / TAU) * C * (flip ? -1 : 1);
              return at(ls, z - across * ctx.wid[i]);
            };
            d = local(a0, false);
            // the mirror image on the other side of the top (or of the centre line of a plate)
            if (mirror) d = Math.max(d, local(Math.PI - a0, true));
          }
          D[k] = d;
          const c = plate
            ? Math.max(gap(k, ((i + 1) % NU) * NV + j), gap(k, i * NV + Math.min(NV - 1, j + 1)))
            : Math.max(gap(k, (i + 1 < NU ? i + 1 : i - 1) * NV + j), gap(k, i * NV + ((j + 1) % NV)));
          cell[k] = c;
        }
      }
      // Pull the vertices next to the outline onto it, so the edge follows the shape instead of
      // stepping along the grid: the stamp reads crisp and smooth at any resolution.
      const pos = ctx.pos;
      const moves: [number, number, number, number][] = [];
      for (let i = 0; i < NU; i++) {
        if (region[i] <= 0) continue;
        const ip = plate || !ctx.shape.gap ? (i + 1) % NU : Math.min(NU - 1, i + 1);
        const im = plate || !ctx.shape.gap ? (i - 1 + NU) % NU : Math.max(0, i - 1);
        for (let j = 0; j < NV; j++) {
          const k = i * NV + j;
          const d = D[k];
          if (d < -1e8 || Math.abs(d) > cell[k] * 1.2) continue;
          const jp = plate ? Math.min(NV - 1, j + 1) : (j + 1) % NV, jm = plate ? Math.max(0, j - 1) : (j - 1 + NV) % NV;
          const a = ip * NV + j, b = im * NV + j, c = i * NV + jp, e = i * NV + jm;
          if (D[a] < -1e8 || D[b] < -1e8 || D[c] < -1e8 || D[e] < -1e8) continue;
          const gi = (D[a] - D[b]) / 2, gj = (D[c] - D[e]) / 2;
          const g2 = gi * gi + gj * gj;
          if (g2 < 1e-12) continue;
          let di = (-d * gi) / g2, dj = (-d * gj) / g2;
          const m = Math.max(Math.abs(di), Math.abs(dj));
          if (m > 0.45) { di *= 0.45 / m; dj *= 0.45 / m; }
          moves.push([k, di, dj, d + di * gi + dj * gj]);
        }
      }
      for (const [k, di, dj, dNew] of moves) {
        const i = Math.floor(k / NV), j = k - i * NV;
        const ip = plate || !ctx.shape.gap ? (i + 1) % NU : Math.min(NU - 1, i + 1);
        const im = plate || !ctx.shape.gap ? (i - 1 + NU) % NU : Math.max(0, i - 1);
        const jp = plate ? Math.min(NV - 1, j + 1) : (j + 1) % NV, jm = plate ? Math.max(0, j - 1) : (j - 1 + NV) % NV;
        const A = ip * NV + j, B = im * NV + j, Cc = i * NV + jp, E = i * NV + jm;
        for (let t = 0; t < 3; t++) {
          const du = (base[A * 3 + t] - base[B * 3 + t]) / 2, dv = (base[Cc * 3 + t] - base[E * 3 + t]) / 2;
          pos[k * 3 + t] += du * di + dv * dj;
        }
        D[k] = dNew;
      }
      if (moves.length) ctx.touch();
      displace(ctx, region, (_i, _j, k) => {
        const d = D[k];
        if (d < -1e8) return 0;
        const bevel = Math.max(softW, cell[k] * 1.6);
        const w = plate ? smoothstep(0.2, 0.5, ctx.baseN[k * 3 + 2] * (back ? -1 : 1)) : 1;
        return depth * smoothstep(-bevel * 0.5, bevel * 0.5, d) * w;
      });
    },
  },
  fluid: {
    type: "fluid",
    plate: true,
    name: "Liquid Metal",
    icon: "Lq",
    blurb: "Flowing molten blobs with drops spilling over the edges. Turn on Live flow to animate.",
    animated: true,
    params: [
      { key: "amount", label: "Bulge", type: "range", min: 0, max: 3, step: 0.05, default: 1.1, unit: "mm" },
      { key: "scale", label: "Blob size", type: "range", min: 2, max: 20, step: 0.1, default: 7, unit: "mm" },
      { key: "flow", label: "Swirl", type: "range", min: 0, max: 3, step: 0.05, default: 1.3 },
      { key: "gloop", label: "Gloopiness", type: "range", min: 0, max: 1, step: 0.01, default: 0.45 },
      { key: "drips", label: "Edge drips", type: "range", min: 0, max: 16, step: 1, default: 5, only: "band" },
      { key: "dripLength", label: "Drip length", type: "range", min: 0, max: 8, step: 0.1, default: 3, unit: "mm", only: "band" },
      { key: "dripWidth", label: "Drip width", type: "range", min: 0.4, max: 4, step: 0.05, default: 1.5, unit: "mm", only: "band" },
      { key: "speed", label: "Flow speed", type: "range", min: 0, max: 2, step: 0.05, default: 0.6 },
      { key: "seed", label: "Seed", type: "seed", default: 7 },
    ],
    apply(ctx, p, region) {
      const n = simplex(num(p, "seed"));
      const sc = 1 / num(p, "scale");
      const flow = num(p, "flow"), amt = num(p, "amount"), gloop = num(p, "gloop");
      const t = ctx.time * num(p, "speed");
      const b = ctx.base;
      displace(ctx, region, (_i, _j, k) => {
        const x = b[k * 3] * sc, y = b[k * 3 + 1] * sc, z = b[k * 3 + 2] * sc;
        // low-frequency domain warp keeps the flow smooth (high-frequency warps crumple the surface)
        const hx = x * 0.45, hy = y * 0.45, hz = z * 0.45;
        const wx = n.noise(hx + 3.1, hy - t * 0.25, hz + 7.7);
        const wy = n.noise(hx - 5.3 + t * 0.15, hy + 1.9, hz - 2.4);
        const wz = n.noise(hx + 8.2, hy + 4.4, hz + t * 0.2);
        const f = flow * 0.55;
        const v = n.fbm(x + f * wx, y + f * wy, z + f * wz + t * 0.12, 2, 2, 0.3);
        // smooth, rounded blobs: soft-clamp and ease so peaks stay round like surface tension
        const e = smoothstep(-0.55, 0.75, v);
        return amt * (e * e * (3 - 2 * e)) * (1 - gloop * 0.35) + amt * gloop * 0.35 * smoothstep(0.15, 0.6, v);
      });
      // edge drips: stretch the band's side edge into hanging tongues ending in a droplet
      const count = num(p, "drips");
      if (count > 0 && num(p, "dripLength") > 0 && !ctx.plate) {
        const rnd = mulberry32(num(p, "seed") * 31 + 5);
        const drips = Array.from({ length: count }, () => ({
          th: rnd() * TAU,
          side: rnd() < 0.5 ? -1 : 1,
          len: num(p, "dripLength") * (0.45 + rnd() * 0.75),
          w: num(p, "dripWidth") * (0.7 + rnd() * 0.6),
          wob: rnd() * TAU,
        }));
        const { NU, NV, pos, theta, R } = ctx;
        const N = ctx.normals();
        for (let i = 0; i < NU; i++) {
          if (region[i] <= 0) continue;
          const rr = R + ctx.thick[i];
          for (const d of drips) {
            const arc = Math.abs(wrapAngle(theta[i] - d.th)) * rr;
            if (arc > d.w) continue;
            const tt = arc / d.w;
            const shape = Math.sqrt(Math.max(0, 1 - tt * tt));
            const len = d.len * (0.92 + 0.08 * Math.sin(ctx.time * 1.7 + d.wob)) * shape * region[i];
            for (let j = 0; j < NV; j++) {
              const sn = Math.sin(ctx.phi[j]);
              if (Math.sign(sn) !== d.side) continue;
              const e = smoothstep(0.45, 0.98, Math.abs(sn));
              if (e <= 0) continue;
              const k = (i * NV + j) * 3;
              pos[k + 2] += d.side * len * e;
              const bulb = d.w * 0.45 * shape * e * smoothstep(0.2, 1, len / Math.max(0.01, d.len));
              pos[k] += N[k] * bulb;
              pos[k + 1] += N[k + 1] * bulb;
            }
          }
        }
        ctx.touch();
      }
    },
  },

  melt: {
    type: "melt",
    name: "Dripping Coat",
    icon: "Dc",
    blurb: "A thick molten coat pours over the top and runs down the sides in drips.",
    animated: true,
    params: [
      { key: "coat", label: "Coat thickness", type: "range", min: 0, max: 2.5, step: 0.05, default: 1, unit: "mm" },
      { key: "level", label: "Coverage", type: "range", min: 0, max: 1, step: 0.01, default: 0.3 },
      { key: "wobble", label: "Edge wobble", type: "range", min: 0, max: 1, step: 0.01, default: 0.5 },
      { key: "drips", label: "Drips", type: "range", min: 0, max: 24, step: 1, default: 8 },
      { key: "dripLength", label: "Drip length", type: "range", min: 0, max: 20, step: 0.1, default: 9, unit: "mm" },
      { key: "dripWidth", label: "Drip width", type: "range", min: 0.4, max: 5, step: 0.05, default: 2.2, unit: "mm" },
      { key: "speed", label: "Flow speed", type: "range", min: 0, max: 2, step: 0.05, default: 0.3 },
      { key: "seed", label: "Seed", type: "seed", default: 3 },
    ],
    apply(ctx, p, region) {
      const n = simplex(num(p, "seed") + 11);
      const rnd = mulberry32(num(p, "seed") * 17 + 3);
      const coat = num(p, "coat"), level = num(p, "level"), wob = num(p, "wobble");
      const Rout = ctx.R + ctx.shape.topThickness;
      const yCut = Rout * (1 - 2 * level);
      const t = ctx.time * num(p, "speed");
      const W = Math.max(ctx.shape.width, ctx.shape.topWidth);
      const drips = Array.from({ length: num(p, "drips") }, (_, i) => ({
        z: (rnd() - 0.5) * W * 0.8,
        side: i % 2 ? -1 : 1,
        len: num(p, "dripLength") * (0.35 + rnd() * 0.9),
        w: num(p, "dripWidth") * (0.6 + rnd() * 0.7),
        ph: rnd() * TAU,
      }));
      const b = ctx.base;
      displace(ctx, region, (_i, _j, k) => {
        const x = b[k * 3], y = b[k * 3 + 1], z = b[k * 3 + 2];
        const edge = yCut + wob * 2.2 * n.noise(x * 0.25, z * 0.3, 1.3);
        let d = coat * smoothstep(edge - 0.9, edge + 0.9, y);
        d *= 1 + 0.18 * n.noise(x * 0.16, y * 0.16, z * 0.2 + t * 0.3);
        for (const dr of drips) {
          if (Math.sign(x) !== dr.side) continue;
          const below = edge - y; // distance run down past the edge
          const len = dr.len * (0.9 + 0.1 * Math.sin(t * 2 + dr.ph));
          if (below < -1 || below > len + dr.w) continue;
          const dz = Math.abs(z - dr.z);
          const taper = 0.55 + 0.45 * smoothstep(0, len, below);
          const half = (dr.w / 2) * taper;
          if (dz > dr.w) continue;
          const body = Math.sqrt(Math.max(0, 1 - (dz / half) ** 2)) * (1 - smoothstep(len - dr.w * 0.2, len, below));
          const bulbD = Math.hypot(dz, below - len) / (dr.w * 0.62);
          const bulb = Math.sqrt(Math.max(0, 1 - bulbD * bulbD)) * 1.35;
          d = Math.max(d, coat * Math.max(body * 0.9, bulb));
        }
        return d;
      });
    },
  },

  twist: {
    type: "twist",
    name: "Twist",
    icon: "Tw",
    blurb: "Rotates the cross-section along the band. Use it with the knife-edge or square profile.",
    params: [
      { key: "turns", label: "Turns", type: "range", min: -12, max: 12, step: 0.5, default: 3 },
      { key: "phase", label: "Phase", type: "range", min: 0, max: 360, step: 1, default: 0, unit: "°" },
      { key: "keepFit", label: "Keep finger fit", type: "toggle", default: true },
    ],
    apply(ctx, p, region) {
      const { NU, NV, pos, R } = ctx;
      // cumulative region so partial twists stay continuous
      const cum = new Float32Array(NU + 1);
      for (let i = 0; i < NU; i++) cum[i + 1] = cum[i] + region[i];
      const total = cum[NU] || 1;
      const turns = num(p, "turns"), ph = (num(p, "phase") * Math.PI) / 180;
      const keep = !!p.keepFit;
      // A fractional twist (say 3.5 turns) would leave the cross-section half a turn off where
      // the band closes, which shows as a hard step. Ease into the nearest whole number of turns
      // over the last stretch so the seam always meets. The phase follows the region so it
      // never jumps at the region's edges either.
      const whole = Math.round(turns), fix = Math.abs(turns - whole) > 1e-6;
      for (let i = 0; i < NU; i++) {
        const t = cum[i] / total;
        const tw = ph * region[i];
        const a = turns * TAU * t + tw;
        const w = fix ? smoothstep(0.82, 1, t) : 0;
        const b = whole * TAU * t + tw;
        const ca = Math.cos(a), sa = Math.sin(a);
        const cb = Math.cos(b), sb = Math.sin(b);
        const th = ctx.theta[i];
        const ct = Math.cos(th), st = Math.sin(th);
        const center = R + ctx.thick[i] / 2;
        for (let j = 0; j < NV; j++) {
          const q = (i * NV + j) * 3;
          const rho = pos[q] * ct + pos[q + 1] * st;
          const along = -pos[q] * st + pos[q + 1] * ct;
          const lx = rho - center, lz = pos[q + 2];
          let nr = center + (lx * ca - lz * sa) * (1 - w) + (lx * cb - lz * sb) * w;
          const nz = (lx * sa + lz * ca) * (1 - w) + (lx * sb + lz * cb) * w;
          if (keep) nr = Math.max(nr, R);
          pos[q] = nr * ct - along * st;
          pos[q + 1] = nr * st + along * ct;
          pos[q + 2] = nz;
        }
      }
      ctx.touch();
    },
  },

  wave: {
    type: "wave",
    name: "Wave Band",
    icon: "Wv",
    blurb: "Makes the whole band snake or pinch from side to side.",
    params: [
      { key: "mode", label: "Mode", type: "select", default: "snake", options: [
        { value: "snake", label: "Snake" }, { value: "pinch", label: "Pinch" }, { value: "both", label: "Snake + pinch" },
      ] },
      { key: "waves", label: "Waves", type: "range", min: 1, max: 16, step: 1, default: 4 },
      { key: "amp", label: "Amplitude", type: "range", min: 0, max: 6, step: 0.05, default: 1.5, unit: "mm" },
      { key: "pinch", label: "Pinch amount", type: "range", min: 0, max: 0.9, step: 0.01, default: 0.4 },
      { key: "phase", label: "Phase", type: "range", min: 0, max: 360, step: 1, default: 0, unit: "°" },
    ],
    apply(ctx, p, region) {
      const { NU, NV, pos } = ctx;
      const k = num(p, "waves"), amp = num(p, "amp"), pinch = num(p, "pinch");
      const ph = (num(p, "phase") * Math.PI) / 180;
      const mode = String(p.mode);
      for (let i = 0; i < NU; i++) {
        const s = Math.sin(k * ctx.theta[i] + ph) * region[i];
        const shift = mode !== "pinch" ? amp * s : 0;
        const sc = mode !== "snake" ? 1 + pinch * Math.sin(2 * k * ctx.theta[i] + ph) * region[i] : 1;
        for (let j = 0; j < NV; j++) {
          const q = (i * NV + j) * 3 + 2;
          pos[q] = pos[q] * sc + shift;
        }
      }
      ctx.touch();
    },
  },

  ripple: {
    type: "ripple",
    name: "Ripples",
    icon: "Rp",
    blurb: "Rhythmic ridges around the band, straight or diagonal. Fine and straight, it makes a fluted band. On pendants and studs: sunburst, lines or rings.",
    plate: true,
    params: [
      { key: "style", label: "Style", type: "select", default: "sunburst", only: "plate", options: [
        { value: "sunburst", label: "Sunburst" }, { value: "lines", label: "Straight lines" }, { value: "rings", label: "Rings" },
      ] },
      PLATE_SIDE,
      { key: "count", label: "Ridges", type: "range", min: 3, max: 160, step: 1, default: 36 },
      { key: "amp", label: "Height", type: "range", min: 0, max: 1.5, step: 0.01, default: 0.3, unit: "mm" },
      { key: "angle", label: "Slant", type: "range", min: -70, max: 70, step: 1, default: 30, unit: "°" },
      { key: "shape", label: "Profile", type: "select", default: "sine", options: [
        { value: "sine", label: "Smooth" }, { value: "ridge", label: "Sharp ridges" }, { value: "step", label: "Terraces" },
      ] },
    ],
    apply(ctx, p, region) {
      const count = Math.round(num(p, "count")), amp = num(p, "amp");
      const tan = Math.tan((num(p, "angle") * Math.PI) / 180);
      const shape = String(p.shape);
      const plate = ctx.plate;
      const style = String(p.style), side = String(p.side);
      const ang = (num(p, "angle") * Math.PI) / 180;
      displace(ctx, region, (i, j, k) => {
        let ph: number, fade = 1;
        if (plate) {
          fade = plateSide(ctx, k, side);
          if (fade <= 0) return 0;
          const x = ctx.base[k * 3], y = ctx.base[k * 3 + 1];
          const r = Math.hypot(x, y), R = ctx.wid[i] / 2;
          if (style === "lines") ph = ((x * Math.cos(ang) + y * Math.sin(ang)) / plate.W) * count * TAU;
          else if (style === "rings") ph = (r / Math.max(0.1, R)) * count * TAU * 0.5;
          else {
            // rays fade into the centre, where they would crowd together
            ph = count * ctx.theta[i] + tan * (r / Math.max(0.1, R)) * TAU;
            fade *= smoothstep(0.08, 0.3, r / Math.max(0.1, R));
          }
        } else {
          const { z, C } = surfaceCoords(ctx, i, j);
          ph = count * ctx.theta[i] + (tan * z * TAU * count) / C;
        }
        return fade * ripple(ph);
      });
      function ripple(ph: number) {
        if (shape === "ridge") return amp * (1 - Math.abs(Math.sin(ph / 2)) * 2 + 0.5);
        if (shape === "step") {
          const f = ph / TAU - Math.floor(ph / TAU);
          return amp * (smoothstep(0.0, 0.12, f) - f * 0.6);
        }
        return amp * 0.5 * (1 + Math.sin(ph));
      }
    },
  },

  hammered: {
    type: "hammered",
    plate: true,
    name: "Hammered",
    icon: "Hm",
    blurb: "Hand-forged hammer dents. Combine with the satin finish for an artisan look.",
    params: [
      { key: "size", label: "Dent size", type: "range", min: 0.5, max: 6, step: 0.05, default: 2, unit: "mm" },
      { key: "depth", label: "Depth", type: "range", min: 0, max: 0.8, step: 0.01, default: 0.18, unit: "mm" },
      { key: "irregular", label: "Irregularity", type: "range", min: 0, max: 1, step: 0.01, default: 0.85 },
      { key: "seed", label: "Seed", type: "seed", default: 1 },
    ],
    apply(ctx, p, region) {
      const sc = 1 / num(p, "size"), depth = num(p, "depth"), jit = num(p, "irregular");
      const seed = num(p, "seed");
      const b = ctx.base;
      displace(ctx, region, (_i, _j, k) => {
        const w = worley(b[k * 3] * sc, b[k * 3 + 1] * sc, b[k * 3 + 2] * sc, seed, jit);
        const r = w.f1 / Math.max(1e-4, w.f2);
        return -depth * (1 - r * r) * (0.7 + 0.6 * w.id);
      });
    },
  },

  organic: {
    type: "organic",
    plate: true,
    name: "Organic Cells",
    icon: "Oc",
    blurb: "Voronoi cells: raised veins like a leaf, puffy cells, or a cratered surface.",
    params: [
      { key: "mode", label: "Style", type: "select", default: "veins", options: [
        { value: "veins", label: "Raised veins" }, { value: "cells", label: "Puffy cells" }, { value: "craters", label: "Craters" },
      ] },
      { key: "scale", label: "Cell size", type: "range", min: 0.8, max: 10, step: 0.05, default: 3, unit: "mm" },
      { key: "depth", label: "Depth", type: "range", min: 0, max: 1.5, step: 0.01, default: 0.45, unit: "mm" },
      { key: "width", label: "Vein width", type: "range", min: 0.02, max: 0.6, step: 0.01, default: 0.14 },
      { key: "jitter", label: "Randomness", type: "range", min: 0, max: 1, step: 0.01, default: 1 },
      { key: "seed", label: "Seed", type: "seed", default: 4 },
    ],
    apply(ctx, p, region) {
      const sc = 1 / num(p, "scale"), depth = num(p, "depth"), width = num(p, "width");
      const seed = num(p, "seed"), jit = num(p, "jitter");
      const mode = String(p.mode);
      const b = ctx.base;
      displace(ctx, region, (_i, _j, k) => {
        const w = worley(b[k * 3] * sc, b[k * 3 + 1] * sc, b[k * 3 + 2] * sc, seed + 900, jit);
        const e = w.f2 - w.f1;
        if (mode === "veins") return depth * (1 - smoothstep(0, width, e));
        if (mode === "cells") return depth * Math.sqrt(smoothstep(0, width * 2.5, e));
        return -depth * (1 - smoothstep(0, 0.55, w.f1)) * smoothstep(0, width, e);
      });
    },
  },

  noise: {
    type: "noise",
    plate: true,
    name: "Rough Noise",
    icon: "Rn",
    blurb: "Natural stone or bark-like roughness. Ridged mode looks like lava rock.",
    params: [
      { key: "amount", label: "Amount", type: "range", min: 0, max: 2.5, step: 0.01, default: 0.45, unit: "mm" },
      { key: "scale", label: "Scale", type: "range", min: 0.5, max: 20, step: 0.1, default: 4, unit: "mm" },
      { key: "octaves", label: "Detail", type: "range", min: 1, max: 5, step: 1, default: 3 },
      { key: "stretch", label: "Stretch around", type: "range", min: 0.2, max: 6, step: 0.05, default: 1 },
      { key: "ridged", label: "Ridged (lava)", type: "toggle", default: false },
      { key: "seed", label: "Seed", type: "seed", default: 2 },
    ],
    apply(ctx, p, region) {
      const n = simplex(num(p, "seed") + 50);
      const sc = 1 / num(p, "scale"), amt = num(p, "amount"), oct = num(p, "octaves");
      const ridged = !!p.ridged, st = num(p, "stretch");
      if (ctx.plate) {
        const b = ctx.base;
        displace(ctx, region, (_i, _j, k) => {
          const v = n.fbm(b[k * 3] * sc * st, b[k * 3 + 1] * sc, b[k * 3 + 2] * sc, oct);
          return ridged ? amt * (Math.pow(1 - Math.abs(v), 3) - 0.3) : amt * v;
        });
        return;
      }
      displace(ctx, region, (i, j) => {
        const { s, z, C } = surfaceCoords(ctx, i, j);
        // wrap the around-coordinate on a circle so the seam is invisible
        const rr = (C / TAU) * sc / st;
        const a = (s / C) * TAU;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr, zz = z * sc + ctx.prof[j * 2] * 0.7;
        const v = n.fbm(x, y, zz, oct);
        if (ridged) return amt * (Math.pow(1 - Math.abs(v), 3) - 0.3);
        return amt * v;
      });
    },
  },

  glitch: {
    type: "glitch",
    name: "Glitch",
    icon: "Gl",
    blurb: "Digital slices that jump out and shift sideways, like a corrupted 3D file.",
    params: [
      { key: "slices", label: "Slices", type: "range", min: 4, max: 120, step: 1, default: 36 },
      { key: "chance", label: "Glitchiness", type: "range", min: 0, max: 1, step: 0.01, default: 0.45 },
      { key: "offset", label: "Pop out", type: "range", min: 0, max: 3, step: 0.05, default: 0.7, unit: "mm" },
      { key: "shift", label: "Side shift", type: "range", min: 0, max: 4, step: 0.05, default: 0.8, unit: "mm" },
      { key: "seed", label: "Seed", type: "seed", default: 9 },
    ],
    apply(ctx, p, region) {
      const { NU, NV, pos, mask } = ctx;
      const slices = Math.round(num(p, "slices"));
      const rnd = mulberry32(num(p, "seed") * 101 + 7);
      const table = Array.from({ length: slices }, () => ({ on: rnd(), a: rnd(), b: rnd() * 2 - 1 }));
      const chance = num(p, "chance"), off = num(p, "offset"), sh = num(p, "shift");
      for (let i = 0; i < NU; i++) {
        const sl = table[Math.floor((i / NU) * slices) % slices];
        if (sl.on > chance) continue;
        const w = region[i];
        const ct = Math.cos(ctx.theta[i]), st = Math.sin(ctx.theta[i]);
        for (let j = 0; j < NV; j++) {
          const k = i * NV + j, q = k * 3;
          const m = mask[k] * w;
          pos[q] += ct * off * sl.a * m;
          pos[q + 1] += st * off * sl.a * m;
          pos[q + 2] += sh * sl.b * w;
        }
      }
      ctx.touch();
    },
  },

  crystal: {
    type: "crystal",
    name: "Crystal Facets",
    icon: "Cf",
    blurb: "Slices the band into flat facets, like a cut gemstone.",
    params: [
      { key: "facets", label: "Facets around", type: "range", min: 3, max: 48, step: 1, default: 9 },
      { key: "rows", label: "Rows", type: "range", min: 1, max: 4, step: 1, default: 2 },
      { key: "depth", label: "Cut depth", type: "range", min: 0, max: 3, step: 0.02, default: 1.1, unit: "mm" },
      { key: "bevel", label: "Bevel", type: "range", min: 0, max: 2, step: 0.01, default: 0.45 },
      { key: "chaos", label: "Chaos", type: "range", min: 0, max: 1, step: 0.01, default: 0.5 },
      { key: "seed", label: "Seed", type: "seed", default: 5 },
    ],
    apply(ctx, p, region) {
      const { NU, NV, pos, mask, R } = ctx;
      const F = Math.round(num(p, "facets")), rows = Math.round(num(p, "rows"));
      const depth = num(p, "depth"), chaos = num(p, "chaos"), bevel = num(p, "bevel");
      const rnd = mulberry32(num(p, "seed") * 7 + 1);
      const planes: { nx: number; ny: number; nz: number; h: number }[] = [];
      for (let r = 0; r < rows; r++) {
        for (let f = 0; f < F; f++) {
          const a = ((f + (r % 2) * 0.5) / F) * TAU + (rnd() - 0.5) * chaos * (TAU / F);
          const tz = (rows === 1 ? 0 : (r / (rows - 1) - 0.5) * 2 * bevel) + (rnd() - 0.5) * chaos * 0.6;
          const l = Math.hypot(1, tz);
          const nx = Math.cos(a) / l, ny = Math.sin(a) / l, nz = tz / l;
          const T = ctx.shape.thickness + (ctx.shape.topThickness - ctx.shape.thickness) * Math.pow((1 + Math.sin(a)) / 2, ctx.shape.topFocus);
          const rho = R + T - depth * (0.6 + rnd() * chaos * 0.8);
          const W = ctx.shape.width + (ctx.shape.topWidth - ctx.shape.width) * Math.pow((1 + Math.sin(a)) / 2, ctx.shape.topFocus);
          const zr = rows === 1 ? 0 : (r / (rows - 1) - 0.5) * W * 0.5;
          planes.push({ nx, ny, nz, h: rho * (nx * Math.cos(a) + ny * Math.sin(a)) + zr * nz });
        }
      }
      for (let i = 0; i < NU; i++) {
        const w = region[i];
        if (w <= 0) continue;
        const ct = Math.cos(ctx.theta[i]), st = Math.sin(ctx.theta[i]);
        for (let j = 0; j < NV; j++) {
          const k = i * NV + j;
          const m = mask[k] * w;
          if (m <= 0.001) continue;
          const q = k * 3;
          const x = pos[q], y = pos[q + 1], z = pos[q + 2];
          let s = 0;
          for (const pl of planes) {
            const er = ct * pl.nx + st * pl.ny;
            if (er < 0.25) continue;
            const over = x * pl.nx + y * pl.ny + z * pl.nz - pl.h;
            if (over > 0) s = Math.max(s, over / er);
          }
          if (s <= 0) continue;
          const rho = x * ct + y * st;
          s = Math.min(s, Math.max(0, rho - R - 0.35));
          pos[q] -= ct * s * m;
          pos[q + 1] -= st * s * m;
        }
      }
      ctx.touch();
    },
  },

  rope: {
    type: "rope",
    name: "Rope Braid",
    icon: "Rb",
    blurb: "Twisted strands like a rope or a braided cable.",
    params: [
      { key: "strands", label: "Strands", type: "range", min: 2, max: 10, step: 1, default: 3 },
      { key: "twists", label: "Twists", type: "range", min: 2, max: 60, step: 1, default: 14 },
      { key: "depth", label: "Groove depth", type: "range", min: 0, max: 1.2, step: 0.01, default: 0.4, unit: "mm" },
      { key: "sharp", label: "Groove sharpness", type: "range", min: 0.3, max: 4, step: 0.05, default: 1.4 },
    ],
    apply(ctx, p, region) {
      const S = num(p, "strands"), K = Math.round(num(p, "twists")), depth = num(p, "depth"), sh = num(p, "sharp");
      displace(ctx, region, (i, j) => {
        const g = 0.5 + 0.5 * Math.cos(S * ctx.phi[j] - K * ctx.theta[i]);
        return -depth * Math.pow(1 - g, sh);
      });
    },
  },

  pattern: {
    type: "pattern",
    name: "Engraved Pattern",
    icon: "Ep",
    blurb: "A repeating engraved or embossed pattern: knurl, lines, beads, scales, waves or checker.",
    plate: true,
    params: [
      PLATE_SIDE,
      { key: "mode", label: "Pattern", type: "select", default: "knurl", options: [
        { value: "knurl", label: "Diamond knurl" }, { value: "lines", label: "Engraved lines" },
        { value: "dots", label: "Beads (milgrain)" }, { value: "scales", label: "Dragon scales" },
        { value: "waves", label: "Wave lines" }, { value: "checker", label: "Checkerboard" },
        { value: "greek", label: "Greek key" },
      ] },
      { key: "size", label: "Size", type: "range", min: 0.4, max: 6, step: 0.05, default: 1.4, unit: "mm" },
      { key: "depth", label: "Depth", type: "range", min: -0.8, max: 0.8, step: 0.01, default: 0.2, unit: "mm" },
      { key: "slant", label: "Slant", type: "range", min: -60, max: 60, step: 1, default: 0, unit: "°" },
      { key: "line", label: "Line width", type: "range", min: 0.05, max: 0.5, step: 0.01, default: 0.18 },
    ],
    apply(ctx, p, region) {
      const size = num(p, "size"), depth = num(p, "depth"), lw = num(p, "line");
      const tan = Math.tan((num(p, "slant") * Math.PI) / 180);
      const mode = String(p.mode);
      const fr = (x: number) => x - Math.floor(x);
      const tri = (x: number) => 1 - Math.abs(2 * fr(x) - 1);
      const side = String(p.side);
      displace(ctx, region, (i, j, k) => {
        let a: number, b: number, fade = 1;
        if (ctx.plate) {
          // flat on the face of a pendant or stud
          fade = plateSide(ctx, k, side);
          if (fade <= 0) return 0;
          const x = ctx.base[k * 3], y = ctx.base[k * 3 + 1];
          a = (x + y * tan) / size;
          b = y / size;
        } else {
          const { s, z, C } = surfaceCoords(ctx, i, j);
          const count = Math.max(3, Math.round(C / size));
          a = (s / C) * count + (z * tan) / size; // periodic around the ring
          b = z / size;
        }
        return fade * cell(a, b);
      });
      function cell(a: number, b: number) {
        switch (mode) {
          case "knurl":
            return depth * Math.min(tri(a + b), tri(a - b));
          case "lines":
            return -depth * smoothstep(1 - lw * 1.4, 1 - lw * 0.6, tri(a));
          case "dots": {
            const da = fr(a) - 0.5, db = fr(b + 0.5) - 0.5;
            const r = Math.hypot(da, db) / 0.45;
            return depth * Math.sqrt(Math.max(0, 1 - r * r));
          }
          case "scales": {
            // each row of scales overlaps the row below; later rows win
            let h = 0;
            const r0 = Math.floor(b);
            for (let row = r0 - 1; row <= r0 + 1; row++) {
              const aa = a + (((row % 2) + 2) % 2 ? 0.5 : 0);
              const la = fr(aa) - 0.5;
              const lb = b - row; // 0 = scale root, grows toward its rounded tip
              const r = Math.hypot(la / 0.62, (lb - 0.35) / 0.95);
              if (r < 1) h = Math.sqrt(1 - r * r) * (0.35 + 0.65 * Math.min(1, Math.max(0, lb + 0.3)));
            }
            return depth * 2.2 * h;
          }
          case "waves": {
            const g = tri(b * 1.5 + 0.25 * Math.sin(a * TAU));
            return -depth * smoothstep(1 - lw * 1.4, 1 - lw * 0.5, g);
          }
          case "checker":
            return (Math.floor(a) + Math.floor(b + 0.5)) % 2 === 0 ? depth : 0;
          case "greek": {
            // stylised meander: lines along a with hooks every cell
            const la = fr(a), lb = fr(b * 0.5 + 0.5);
            const on =
              lb < lw || lb > 1 - lw ||
              (la < lw && lb < 0.75) ||
              (Math.abs(la - 0.5) < lw / 2 && lb > 0.25) ||
              (lb > 0.5 - lw / 2 && lb < 0.5 + lw / 2 && la > 0.25 && la < 0.5);
            return on ? -depth : 0;
          }
        }
        return 0;
      }
    },
  },
};

/** Distance along a plate's outline per column (mm), from the outline radii (wid / 2). */
function outlineArc(ctx: RingCtx) {
  const { NU, theta, wid } = ctx;
  const cum = new Float32Array(NU + 1);
  for (let i = 0; i < NU; i++) {
    const i1 = (i + 1) % NU;
    const r0 = wid[i] / 2, r1 = wid[i1] / 2;
    const t1 = i1 === 0 ? TAU : theta[i1];
    cum[i + 1] = cum[i] + Math.hypot(r1 * Math.cos(t1) - r0 * Math.cos(theta[i]), r1 * Math.sin(t1) - r0 * Math.sin(theta[i]));
  }
  return cum;
}

FILTERS.milgrain = {
  type: "milgrain",
  name: "Milgrain",
  icon: "Mg",
  blurb: "Rows of tiny beads along the edges, the classic vintage finish. On pendants and studs they follow the outline.",
  plate: true,
  params: [
    { key: "rows", label: "Rows", type: "select", default: "edges", options: [
      { value: "edges", label: "Both edges" }, { value: "front", label: "Front edge" }, { value: "back", label: "Back edge" },
      { value: "centre", label: "Centre line" }, { value: "edges-centre", label: "Edges + centre" },
    ], only: "band" },
    { key: "side", label: "Side", type: "select", default: "front", only: "plate", options: [
      { value: "front", label: "Front" }, { value: "back", label: "Back" }, { value: "both", label: "Front and back" },
    ] },
    { key: "bead", label: "Bead size", type: "range", min: 0.2, max: 1.4, step: 0.01, default: 0.5, unit: "mm" },
    { key: "height", label: "Height", type: "range", min: 0.1, max: 1, step: 0.01, default: 0.7 },
    { key: "spacing", label: "Space between beads", type: "range", min: 0, max: 1, step: 0.01, default: 0.06, unit: "mm" },
    { key: "inset", label: "From the edge", type: "range", min: 0, max: 4, step: 0.01, default: 0.45, unit: "mm" },
  ],
  apply(ctx, p, region) {
    const bead = num(p, "bead"), rb = bead / 2, hgt = num(p, "height") * rb;
    const pitch = bead + num(p, "spacing");
    const inset = num(p, "inset");
    const { NU, base, baseN } = ctx;
    const bump = (da: number, dz: number) => {
      const r2 = (da * da + dz * dz) / (rb * rb);
      return r2 < 1 ? hgt * Math.sqrt(1 - r2) : 0;
    };
    if (ctx.plate) {
      const side = String(p.side);
      const cum = outlineArc(ctx);
      const L = cum[NU];
      const count = Math.max(6, Math.round(L / pitch));
      const step = L / count;
      displace(ctx, region, (i, _j, k) => {
        const nz = baseN[k * 3 + 2];
        const face = nz > 0.35 ? "front" : nz < -0.35 ? "back" : "";
        if (!face || (side !== "both" && side !== face)) return 0;
        const r = Math.hypot(base[k * 3], base[k * 3 + 1]);
        const dz = ctx.wid[i] / 2 - inset - rb - r; // across the line of beads
        if (Math.abs(dz) > rb) return 0;
        const sArc = cum[i];
        const da = sArc - (Math.floor(sArc / step) + 0.5) * step;
        return bump(da, dz) * Math.abs(nz);
      });
      return;
    }
    const rows = String(p.rows);
    const C = TAU * (ctx.R + ctx.shape.thickness);
    const count = Math.max(8, Math.round(C / pitch));
    displace(ctx, region, (i, j, k) => {
      const q = k * 3;
      // only the outward-facing surface
      const th = ctx.theta[i];
      const radial = baseN[q] * Math.cos(th) + baseN[q + 1] * Math.sin(th);
      if (radial < 0.15) return 0;
      const z = base[q + 2];
      const hw = ctx.wid[i] / 2;
      const lines: number[] = [];
      if (rows === "edges" || rows === "edges-centre" || rows === "front") lines.push(hw - inset - rb);
      if (rows === "edges" || rows === "edges-centre" || rows === "back") lines.push(-(hw - inset - rb));
      if (rows === "centre" || rows === "edges-centre") lines.push(0);
      let h = 0;
      const a = (th / TAU) * count;
      const da = (a - Math.floor(a) - 0.5) * (C / count);
      for (const zc of lines) h = Math.max(h, bump(da, z - zc));
      void j;
      return h * Math.min(1, radial * 1.6);
    });
  },
};

FILTERS.nest = {
  type: "nest",
  name: "Wrap Around Stone",
  icon: "Ws",
  blurb: "The band curves and widens around a stone, like a bypass or a nestled contour ring. Pick the stone by its number in the Stones tab.",
  params: [
    { key: "mode", label: "Style", type: "select", default: "swirl", options: [
      { value: "bypass", label: "Bypass (S-curve)" }, { value: "cradle", label: "Cradle (widens around it)" }, { value: "swirl", label: "Swirl (both)" },
    ] },
    { key: "stone", label: "Stone number", type: "range", min: 1, max: 30, step: 1, default: 1 },
    { key: "amount", label: "Curve", type: "range", min: 0, max: 6, step: 0.05, default: 1.6, unit: "mm" },
    { key: "length", label: "Curve length", type: "range", min: 3, max: 40, step: 0.5, default: 12, unit: "mm" },
    { key: "flip", label: "Flip the curve", type: "toggle", default: false },
    { key: "rim", label: "Metal around the stone", type: "range", min: 0, max: 2, step: 0.05, default: 0.45, unit: "mm" },
  ],
  apply(ctx, p, region) {
    const st = ctx.stones?.[Math.round(num(p, "stone")) - 1];
    if (!st) return;
    const { NU, NV, pos } = ctx;
    const mode = String(p.mode);
    const A = num(p, "amount") * (p.flip ? -1 : 1);
    const L = Math.max(1, num(p, "length")) / 2;
    const rim = num(p, "rim");
    const ts = st.u * TAU;
    const Rout = ctx.R + ctx.shape.thickness;
    for (let i = 0; i < NU; i++) {
      const dmm = wrapAngle(ctx.theta[i] - ts) * Rout;
      const t = dmm / L;
      if (Math.abs(t) >= 1.6) continue;
      const w = region[i];
      // S-curve: out to one side before the stone, to the other after, crossing under it
      let shift = 0;
      if (mode !== "cradle" && Math.abs(t) < 1) shift = -A * Math.sin(Math.PI * t) * (1 - t * t) * 1.3;
      // cradle: the band widens to hold the stone with a rim of metal, then narrows back
      let sc = 1;
      if (mode !== "bypass") {
        const need = (st.size + 2 * rim) / Math.max(0.3, ctx.wid[i]);
        const u = dmm / Math.max(0.6, st.size * 0.5 + rim + 1.2);
        if (need > 1 && Math.abs(u) < 1) sc = 1 + (need - 1) * (1 - u * u) ** 2;
      }
      shift *= w;
      sc = 1 + (sc - 1) * w;
      if (shift === 0 && sc === 1) continue;
      // widen about the stone, which may sit off the centre line (v = ±0.25 is the edge of the outer face)
      const zs = Math.sin(Math.max(-0.25, Math.min(0.25, st.v)) * TAU) * ctx.wid[i] * 0.5;
      for (let j = 0; j < NV; j++) {
        const q = (i * NV + j) * 3 + 2;
        pos[q] = (pos[q] - zs) * sc + zs + shift;
      }
    }
    ctx.touch();
  },
};

// ---- floral hand engraving ------------------------------------------------------------------

interface Motif { x: number; z: number; ang: number; size: number; type: "leaf" | "flower" | "bud"; petals: number }

/**
 * Lay out a floral engraving in surface millimetres: x along the band (periodic over C when
 * `period` is set), z across it, within |z| < H.
 */
function floralLayout(style: string, scale: number, density: number, H: number, len: number, periodic: boolean, seed: number) {
  const rnd = mulberry32(seed);
  const motifs: Motif[] = [];
  const nP = Math.max(1, Math.round(len / (scale * 4)));
  const P = len / nP; // one wave of the vine
  const A = style === "laurel" ? 0 : H * 0.42;
  const vine = (x: number) => A * Math.sin((TAU * x) / P);
  const slope = (x: number) => (A * TAU * Math.cos((TAU * x) / P)) / P;
  const x0 = periodic ? 0 : -len / 2;
  if (style === "wild") {
    const n = Math.round((len * 2 * H) / (scale * scale) * 0.55 * density);
    const placed: { x: number; z: number; r: number }[] = [];
    for (let k = 0, tries = 0; k < n && tries < n * 30; tries++) {
      const flower = rnd() < 0.45;
      const size = scale * (flower ? 0.7 + rnd() * 0.6 : 0.6 + rnd() * 0.5);
      const r = size * (flower ? 0.5 : 0.45);
      const x = x0 + rnd() * len, z = (rnd() * 2 - 1) * (H - r * 0.6);
      if (placed.some((q) => {
        let dx = Math.abs(q.x - x);
        if (periodic) dx = Math.min(dx, len - dx);
        return Math.hypot(dx, q.z - z) < (q.r + r) * 0.85;
      })) continue;
      placed.push({ x, z, r });
      if (flower) motifs.push({ x, z, ang: rnd() * TAU, size, type: "flower", petals: rnd() < 0.6 ? 5 : 6 });
      else motifs.push({ x: x - Math.cos(0) * r, z, ang: rnd() * TAU, size, type: "leaf", petals: 0 });
      k++;
    }
    return { motifs, vine: null as null | ((x: number) => number), slope, P };
  }
  const steps = Math.max(2, Math.round(4 * density)); // leaves per wave
  for (let w = 0; w < nP; w++) {
    for (let k = 0; k < steps; k++) {
      const x = x0 + w * P + ((k + 0.5) / steps) * P;
      const z = vine(x);
      const dir = Math.atan2(slope(x), 1);
      const up = style === "laurel" ? [1, -1] : [k % 2 ? 1 : -1];
      for (const side of up) {
        const ang = dir + side * (style === "laurel" ? 0.65 : 0.95);
        motifs.push({ x, z, ang, size: scale * (style === "laurel" ? 0.8 : 0.75 + rnd() * 0.3), type: "leaf", petals: 0 });
      }
    }
    if (style === "floral") {
      // a flower on each crest, set just off the vine, and a bud on each trough
      for (const c of [0.25, 0.75]) {
        const x = x0 + w * P + c * P;
        const big = c === 0.25;
        const side = Math.sign(vine(x)) || 1;
        motifs.push({ x, z: vine(x) - side * scale * (big ? 0.15 : 0.3), ang: rnd() * TAU, size: scale * (big ? 1.25 : 0.7), type: big ? "flower" : "bud", petals: big ? 5 : 0 });
      }
    }
  }
  return { motifs, vine, slope, P };
}

/** How deep (0..1) a point is cut by one motif; bright-cut leaves and petals are V-shaped. */
function motifCut(m: Motif, dx: number, dz: number, outline: boolean, lw: number) {
  const leaf = (lx: number, ly: number, L: number, Wd: number) => {
    if (lx <= 0 || lx >= L) return 0;
    const t = lx / L;
    const w = 0.5 * Wd * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.9);
    if (w <= 1e-4) return 0;
    const a = Math.abs(ly);
    if (outline) return Math.max(a < w + lw ? 1 - Math.abs(a - w) / lw : 0, a < lw * 0.6 && t < 0.92 ? 1 - a / (lw * 0.6) : 0);
    if (a >= w) return 0;
    // two facets meeting at the midrib, deepest in the middle of the leaf
    return (1 - a / w) * (0.55 + 0.45 * Math.sin(Math.PI * t));
  };
  const c = Math.cos(m.ang), s = Math.sin(m.ang);
  if (m.type === "leaf") return leaf(dx * c + dz * s, -dx * s + dz * c, m.size, m.size * 0.42);
  const r = Math.hypot(dx, dz);
  if (r > m.size * 0.62) return 0;
  if (m.type === "bud") {
    const rr = r / (m.size * 0.3);
    return outline ? (Math.abs(rr - 1) < lw / (m.size * 0.3) ? 1 - Math.abs(rr - 1) * (m.size * 0.3) / lw : 0) : rr < 1 ? 1 - rr * 0.7 : 0;
  }
  const r0 = m.size * 0.1;
  if (r < r0 * 0.9) return outline ? 0 : 0.15; // the heart of the flower stays proud
  let best = 0;
  for (let k = 0; k < m.petals; k++) {
    const a = m.ang + (k * TAU) / m.petals;
    const ca = Math.cos(a), sa = Math.sin(a);
    const lx = dx * ca + dz * sa - r0, ly = -dx * sa + dz * ca;
    best = Math.max(best, leaf(lx, ly, m.size * 0.5, m.size * 0.3));
  }
  return best;
}

FILTERS.floral = {
  type: "floral",
  name: "Floral Engraving",
  icon: "Fl",
  blurb: "Hand-engraved flowers, leaves and vines, cut bright and faceted like a graver would, or as fine outlines.",
  plate: true,
  params: [
    { key: "style", label: "Design", type: "select", default: "floral", options: [
      { value: "floral", label: "Flowers on a vine" }, { value: "vine", label: "Leafy vine" },
      { value: "laurel", label: "Laurel" }, { value: "wild", label: "Wildflowers" },
    ] },
    { key: "cut", label: "Cut", type: "select", default: "bright", options: [
      { value: "bright", label: "Bright-cut (carved)" }, { value: "outline", label: "Outline" },
    ] },
    PLATE_SIDE,
    { key: "scale", label: "Motif size", type: "range", min: 1, max: 10, step: 0.05, default: 2.6, unit: "mm" },
    { key: "density", label: "Density", type: "range", min: 0.4, max: 2, step: 0.05, default: 1 },
    { key: "depth", label: "Depth", type: "range", min: 0.03, max: 0.6, step: 0.01, default: 0.16, unit: "mm" },
    { key: "line", label: "Line width", type: "range", min: 0.08, max: 0.6, step: 0.01, default: 0.2, unit: "mm" },
    { key: "margin", label: "Border", type: "range", min: 0, max: 2, step: 0.05, default: 0.35, unit: "mm" },
    { key: "seed", label: "Variation", type: "seed", default: 7 },
  ],
  apply(ctx, p, region) {
    const style = String(p.style), outline = String(p.cut) === "outline";
    const scale = num(p, "scale"), depth = num(p, "depth"), lw = num(p, "line"), margin = num(p, "margin");
    const side = String(p.side);
    const plate = ctx.plate;
    const { base, baseN } = ctx;
    let len: number, H: number;
    // on a plate the vine runs round a wreath inside the outline (polar coordinates); wildflowers fill the face
    const wreath = !!plate && style !== "wild";
    let Rm = 0;
    if (plate && wreath) {
      Rm = Math.max(0.5, (Math.min(plate.W, plate.H) / 2 - margin) * 0.68);
      len = TAU * Rm;
      H = Rm * 0.42;
    } else if (plate) {
      len = plate.W - 2 * margin;
      H = plate.H / 2 - margin;
    } else {
      len = TAU * (ctx.R + ctx.shape.thickness);
      let wmin = Infinity;
      for (let i = 0; i < ctx.NU; i++) wmin = Math.min(wmin, ctx.wid[i]);
      H = Math.max(0.3, wmin / 2 - margin);
    }
    const periodic = !plate || wreath;
    const lay = floralLayout(style, scale, num(p, "density"), H, len, periodic, Math.round(num(p, "seed")));
    const centre: Motif | null = wreath && style === "floral" ? { x: 0, z: 0, ang: 0.3, size: Math.min(Rm * 1.05, scale * 1.8), type: "flower", petals: 5 } : null;
    // bin motifs along x so each point only checks its neighbours
    const B = scale * 1.4;
    const nb = Math.max(1, Math.ceil(len / B));
    const bins: Motif[][] = Array.from({ length: nb }, () => []);
    const binOf = (x: number) => {
      const b = Math.floor((periodic ? x : x + len / 2) / B);
      return periodic ? ((b % nb) + nb) % nb : Math.min(nb - 1, Math.max(0, b));
    };
    for (const m of lay.motifs) bins[binOf(m.x)].push(m);
    displace(ctx, region, (i, _j, k) => {
      const q = k * 3;
      let x: number, z: number, fade: number, hw: number;
      let cutCentre = 0;
      if (plate) {
        fade = plateSide(ctx, k, side);
        if (fade <= 0) return 0;
        const px = base[q], py = base[q + 1];
        // stay inside the outline, away from the rounded edge
        const r = Math.hypot(px, py), R = ctx.wid[i] / 2;
        fade *= 1 - smoothstep(R - margin - 0.6, R - margin, r);
        if (wreath) {
          const a = Math.atan2(py, px);
          x = ((a + TAU) % TAU) * Rm;
          z = r - Rm;
        } else {
          x = px;
          z = py;
        }
        if (centre && r < centre.size) cutCentre = motifCut(centre, px, py, outline, lw);
        hw = Infinity;
      } else {
        const th = ctx.theta[i];
        const radial = baseN[q] * Math.cos(th) + baseN[q + 1] * Math.sin(th);
        if (radial < 0.3) return 0;
        x = (th / TAU) * len;
        z = base[q + 2];
        hw = ctx.wid[i] / 2 - margin;
        fade = 1 - smoothstep(hw - 0.25, hw, Math.abs(z));
      }
      if (fade <= 0) return 0;
      let cut = cutCentre;
      if (lay.vine) {
        const d = Math.abs(z - lay.vine(x)) / Math.sqrt(1 + lay.slope(x) ** 2);
        const w = lw * (outline ? 0.8 : 1.1);
        if (d < w) cut = (1 - d / w) * 0.85;
      }
      const b = binOf(x);
      for (let o = -1; o <= 1; o++) {
        const bb = periodic ? (((b + o) % nb) + nb) % nb : b + o;
        if (bb < 0 || bb >= nb) continue;
        for (const m of bins[bb]) {
          let dx = x - m.x;
          if (periodic) dx -= Math.round(dx / len) * len;
          if (Math.abs(dx) > m.size || Math.abs(z - m.z) > m.size) continue;
          cut = Math.max(cut, motifCut(m, dx, z - m.z, outline, lw));
        }
      }
      return -depth * cut * fade;
    });
  },
};

export const FILTER_ORDER = [
  "stamp", "fluid", "melt", "twist", "wave", "crystal", "hammered", "organic", "noise", "ripple", "rope", "pattern", "milgrain", "floral", "nest", "glitch",
];

