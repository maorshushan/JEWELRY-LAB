import * as THREE from "three";
import { PLATE_KINDS, type Design, type Inlay, type ShapeParams } from "../types";
import { buildPlate, plateMinWall } from "./plate";
import { openworkMesh, openworkOf } from "./openwork";
import { hollowBand, hollowOf } from "./hollow";
import type { OpenworkParams } from "../types";

/** Length of band (mm, measured as buildRing measures gaps) to leave out under an openwork centrepiece. */
function openworkGap(s: ShapeParams, o: OpenworkParams) {
  const R0 = s.innerDiameter / 2 + s.topThickness / 2;
  // the band's ends tuck into the frame: stop them a little inside its outer edge
  const half = o.size / 2 - (o.frame === "none" ? o.wire * 0.8 : o.wire * 0.45);
  const phi = Math.max(0, half) / R0;
  return 2 * phi * (s.innerDiameter / 2 + Math.max(s.thickness, 0.3) / 2);
}
import { FILTERS, acrossWeights, regionWeights, type RingCtx } from "./filters";
import { smoothstep } from "./noise";

export const RESOLUTIONS = {
  draft: [220, 44],
  mobile: [420, 76],
  normal: [600, 104],
  high: [900, 150],
  export: [1400, 200],
} as const;
export type Resolution = keyof typeof RESOLUTIONS;

/**
 * Grid size for a shape. The rows across the profile are added for wide or tall
 * pieces (signet faces) so the spacing across stays close to the spacing around,
 * which keeps stamps and other fine detail from looking stretched or stair-stepped.
 */
export function gridSize(s: ShapeParams, res: Resolution): [number, number] {
  const [NU0, NV] = RESOLUTIONS[res];
  const T = Math.max(s.thickness, s.topThickness), W = Math.max(s.width, s.topWidth);
  // bracelets are ~3x the circumference of a ring: add columns so detail stays as fine (up to 2.2x)
  const circ = Math.PI * (s.innerDiameter * (1 + Math.max(0, (s.oval ?? 1) - 1) * 0.5) + 2 * T);
  const NU = Math.round((NU0 * Math.min(2.2, Math.max(1, circ / 66))) / 4) * 4;
  const around = circ / NU;
  const perimeter = 2 * (W + T) * 0.92;
  const wanted = perimeter / (around * 1.5);
  const nv = Math.min(NV * 2, Math.max(NV, Math.ceil(wanted / 4) * 4));
  return [NU, nv];
}

/** Normalised cross-section: x in [0,1] (inner → outer), z in [-1,1]. phi = 0 is the outer middle. */
export function profilePoint(phi: number, s: ShapeParams, out: { x: number; z: number }) {
  const c = Math.cos(phi), sn = Math.sin(phi);
  const ac = Math.abs(c), as = Math.abs(sn);
  let x: number;
  if (c >= 0) x = 0.5 + 0.5 * Math.pow(ac, s.dome);
  else x = 0.5 - 0.5 * Math.pow(ac, Math.max(0.05, s.innerComfort));
  const z = Math.sign(sn) * Math.pow(as, s.edge);
  if (s.concave > 0 && c > 0) x -= s.concave * 0.32 * (1 - z * z) * smoothstep(0, 0.35, c);
  out.x = x;
  out.z = z;
}

/** Profile points spaced evenly by arc length (in mm), so flat faces and corners get equal detail. */
const profCache = new Map<string, Float32Array>();
export function resampledProfile(s: ShapeParams, NV: number) {
  const key = [s.dome, s.innerComfort, s.edge, s.concave, s.thickness, s.topThickness, s.width, s.topWidth, NV].join(",");
  const hit = profCache.get(key);
  if (hit) return hit;
  const M = 4096;
  const T = (s.thickness + s.topThickness) / 2, W = (s.width + s.topWidth) / 4;
  const xs = new Float32Array(M + 1), zs = new Float32Array(M + 1), cum = new Float32Array(M + 1);
  const pt = { x: 0, z: 0 };
  for (let m = 0; m <= M; m++) {
    profilePoint((m / M) * Math.PI * 2, s, pt);
    xs[m] = pt.x;
    zs[m] = pt.z;
    if (m > 0) cum[m] = cum[m - 1] + Math.hypot((xs[m] - xs[m - 1]) * T, (zs[m] - zs[m - 1]) * W);
  }
  const total = cum[M];
  const out = new Float32Array(NV * 2);
  let m = 0;
  for (let j = 0; j < NV; j++) {
    const target = (j / NV) * total;
    while (m < M && cum[m + 1] < target) m++;
    const t = (target - cum[m]) / Math.max(1e-9, cum[m + 1] - cum[m]);
    out[j * 2] = xs[m] + (xs[m + 1] - xs[m]) * t;
    out[j * 2 + 1] = zs[m] + (zs[m + 1] - zs[m]) * t;
  }
  if (profCache.size > 64) profCache.clear();
  profCache.set(key, out);
  return out;
}

export interface RingBuild {
  NU: number;
  NV: number;
  /** Open pieces (cuffs, hoops) don't wrap around: columns run from theta0 over `span` radians. */
  open: boolean;
  theta0: number;
  span: number;
  /** Per column, 1 on the full section, falling towards 0 in the rounded ends of an open piece. */
  taper: Float32Array;
  /** Extra closed metal parts that belong to the band (the ear post of a hoop). */
  extras: { positions: Float32Array; normals: Float32Array; index: Uint32Array }[];
  positions: Float32Array;
  normals: Float32Array;
  index: Uint32Array;
  /** uvs are in mm: u along the band, v across it. `length` is the u extent; `closed` means u wraps. */
  inlayMeshes: { inlay: Inlay; positions: Float32Array; normals: Float32Array; uvs: Float32Array; index: Uint32Array; length: number; closed: boolean }[];
  ctx: RingCtx;
  /** a solid plate (pendant, stud): rows run from the front centre (v = 0) to the back centre (v = 0.5) */
  plate?: boolean;
  /** The body is replaced by extras[0] (an openwork pendant): shown, exported and weighed in its place. Its thinnest part, mm. */
  bodyless?: number;
  /** Hollowed (inside of a band, back of a plate): the metal left over the hollow, mm. */
  hollowWall?: number;
}

const indexCache = new Map<string, Uint32Array>();
function gridIndex(NU: number, NV: number, open = false) {
  const key = NU + "x" + NV + (open ? "o" : "");
  let idx = indexCache.get(key);
  if (idx) return idx;
  const cols = open ? NU - 1 : NU;
  idx = new Uint32Array(cols * NV * 6 + (open ? (NV - 2) * 6 : 0));
  let o = 0;
  for (let i = 0; i < cols; i++) {
    const i1 = (i + 1) % NU;
    for (let j = 0; j < NV; j++) {
      const j1 = (j + 1) % NV;
      const a = i * NV + j, b = i1 * NV + j, c = i1 * NV + j1, d = i * NV + j1;
      idx[o++] = a; idx[o++] = b; idx[o++] = c;
      idx[o++] = a; idx[o++] = c; idx[o++] = d;
    }
  }
  if (open) {
    // close both ends with a fan over the (tiny) end cross-section, wound to match the sides
    const s0 = 0, e0 = (NU - 1) * NV;
    for (let j = 1; j < NV - 1; j++) {
      idx[o++] = s0; idx[o++] = s0 + j; idx[o++] = s0 + j + 1;
      idx[o++] = e0; idx[o++] = e0 + j + 1; idx[o++] = e0 + j;
    }
  }
  indexCache.set(key, idx);
  return idx;
}

/** Periodic central-difference normals on the (theta, phi) grid. */
export function gridNormals(NU: number, NV: number, p: Float32Array, out: Float32Array, open = false) {
  for (let i = 0; i < NU; i++) {
    let ip = ((i + 1) % NU) * NV, im = ((i - 1 + NU) % NU) * NV;
    const ic = i * NV;
    if (open && i === 0) im = ic; // one-sided differences at the ends of an open piece
    if (open && i === NU - 1) ip = ic;
    for (let j = 0; j < NV; j++) {
      const jp = (j + 1) % NV, jm = (j - 1 + NV) % NV;
      const a = (ip + j) * 3, b = (im + j) * 3, c = (ic + jp) * 3, d = (ic + jm) * 3;
      const tx = p[a] - p[b], ty = p[a + 1] - p[b + 1], tz = p[a + 2] - p[b + 2];
      const sx = p[c] - p[d], sy = p[c + 1] - p[d + 1], sz = p[c + 2] - p[d + 2];
      let nx = ty * sz - tz * sy, ny = tz * sx - tx * sz, nz = tx * sy - ty * sx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      const k = (ic + j) * 3;
      out[k] = nx; out[k + 1] = ny; out[k + 2] = nz;
    }
  }
}

export function thicknessAt(s: ShapeParams, theta: number) {
  const soft = Math.pow((1 + Math.sin(theta)) / 2, s.topFocus);
  const sq = smoothstep(1 - 2.2 / s.topFocus, 1 - 0.9 / s.topFocus, Math.sin(theta));
  const t = soft + (Math.max(soft, sq) - soft) * (s.plateau ?? 0);
  return {
    T: s.thickness + (s.topThickness - s.thickness) * t,
    W: s.width + (s.topWidth - s.width) * t,
  };
}

/** A split shank's active settings, or null (only on closed bands without an open centrepiece). */
export function splitOf(s: ShapeParams) {
  const sp = s.split;
  if (!sp?.enabled || (s.gap ?? 0) > 0 || (s.openwork?.enabled && s.openwork.cutBand)) return null;
  const from = THREE.MathUtils.clamp(sp.from, 20, 170), to = THREE.MathUtils.clamp(sp.to, 0, from - 10);
  return { from: (from * Math.PI) / 180, to: (to * Math.PI) / 180, spread: Math.max(0, sp.spread), strand: THREE.MathUtils.clamp(sp.strand, 0.25, 0.75) };
}

/** 0 where the band is whole, rising to 1 where the two strands are furthest apart. */
function splitEnv(sp: NonNullable<ReturnType<typeof splitOf>>, theta: number) {
  const a = Math.abs(Math.atan2(Math.sin(theta - Math.PI / 2), Math.cos(theta - Math.PI / 2))); // angle from the top
  if (a <= sp.to || a >= sp.from) return 0;
  // ease out of the band and back in (no step), running parallel in between
  const x = (a - sp.to) / (sp.from - sp.to);
  const ease = (t: number) => { const q = THREE.MathUtils.clamp(t, 0, 1); return q * q * q * (q * (q * 6 - 15) + 10); };
  return ease(x / 0.4) * ease((1 - x) / 0.4);
}

export function buildRing(design: Design, res: Resolution, time = 0, strandOf?: { side: 1 | -1 }): RingBuild {
  if (design.kind && PLATE_KINDS.includes(design.kind)) return buildPlate(design, res, time);
  const ow = (design.kind ?? "ring") !== "hoops" && design.shape.openwork?.enabled ? openworkOf(design.shape) : null;
  // an openwork centrepiece can open the band under it, so it can be seen through
  const s = ow && ow.cutBand && !(design.shape.gap ?? 0) ? { ...design.shape, gap: openworkGap(design.shape, ow), gapAt: 90 } : design.shape;
  // split shank: the band itself is one strand (towards +z) on both shoulders; the other strand
  // of each shoulder is built the same way (same profile and filters) as its own piece
  const sp = (design.kind ?? "ring") === "hoops" ? null : splitOf(strandOf ? { ...design.shape, gap: 0 } : design.shape);
  const R = s.innerDiameter / 2;
  const [NU, NV] = gridSize(s, res);
  const oval = Math.max(1, s.oval ?? 1);
  const Tb = Math.max(s.thickness, 0.3);
  const gapRad = Math.min(Math.PI, Math.max(0, (s.gap ?? 0) / (R + Tb / 2)));
  const open = gapRad > 1e-4;
  const gapAt = ((s.gapAt ?? 270) * Math.PI) / 180;
  const theta0 = open ? gapAt + gapRad / 2 : 0;
  const span = open ? Math.PI * 2 - gapRad : Math.PI * 2;
  const taper = new Float32Array(NU).fill(1);
  const n = NU * NV;
  const base = new Float32Array(n * 3);
  const theta = new Float32Array(NU), phi = new Float32Array(NV);
  const thick = new Float32Array(NU), wid = new Float32Array(NU);
  const prof = resampledProfile(s, NV);
  for (let j = 0; j < NV; j++) phi[j] = (j / NV) * Math.PI * 2;
  for (let i = 0; i < NU; i++) {
    const th = open ? theta0 + (i / (NU - 1)) * span : (i / NU) * Math.PI * 2;
    theta[i] = th;
    const tw = thicknessAt(s, th);
    let T = tw.T, W = tw.W;
    const c = Math.cos(th), sn = Math.sin(th);
    // oval pieces (bangles): an ellipse, `oval` times wider than tall; innerDiameter is the short side
    const Ri = oval === 1 ? R : (oval * R * R) / Math.hypot(R * c, oval * R * sn);
    let mid = 0.5, f = 1;
    if (open) {
      // round off the ends: the section shrinks like a dome over half its own size
      const arc = (Math.min(i, NU - 1 - i) / (NU - 1)) * span * (Ri + T / 2);
      const L = Math.max(W, T) * 0.5;
      if (arc < L) f = Math.max(0.04, Math.sqrt(1 - (1 - arc / L) ** 2));
      taper[i] = f;
    }
    // split shank: narrow this strand and move it aside; the other strand also sits a hair inside
    // the band where they overlap, so the two surfaces never coincide
    let zc = 0, inset = 1;
    if (sp) {
      const e = splitEnv(sp, th);
      const ws = W * sp.strand;
      zc = (strandOf?.side ?? 1) * (sp.spread / 2 + ws / 2) * e;
      W = W + (ws - W) * e;
      if (strandOf) inset = 0.94 + 0.06 * Math.min(1, e * 3);
    }
    for (let j = 0; j < NV; j++) {
      const rho = Ri + T * (mid + (prof[j * 2] - mid) * f * inset);
      const k = (i * NV + j) * 3;
      base[k] = rho * c;
      base[k + 1] = rho * sn;
      base[k + 2] = prof[j * 2 + 1] * W * 0.5 * f * inset + zc;
    }
    T *= f;
    W *= f;
    thick[i] = T;
    wid[i] = W;
  }
  // Signet face: shave the top flat
  if (s.flatTop > 0) {
    const yc = R + s.topThickness - s.flatTop;
    for (let q = 0; q < n; q++) if (base[q * 3 + 1] > yc) base[q * 3 + 1] = yc;
  }
  const baseN = new Float32Array(n * 3);
  gridNormals(NU, NV, base, baseN, open);
  const mask = new Float32Array(n);
  for (let i = 0; i < NU; i++) {
    const c = Math.cos(theta[i]), sn = Math.sin(theta[i]);
    for (let j = 0; j < NV; j++) {
      const k = i * NV + j;
      const radial = baseN[k * 3] * c + baseN[k * 3 + 1] * sn;
      mask[k] = s.protectInner ? smoothstep(-0.45, 0.2, radial) : 1;
    }
  }
  const pos = base.slice();
  const curN = baseN.slice();
  let normalsDirty = false;
  const ctx: RingCtx = {
    NU, NV, R, theta, phi, thick, wid, prof, base, baseN, mask, pos, time, shape: s,
    stones: design.stones.filter((x) => !x.hidden),
    normals() {
      if (normalsDirty) {
        gridNormals(NU, NV, pos, curN, open);
        normalsDirty = false;
      }
      return curN;
    },
    touch() {
      normalsDirty = true;
    },
  };
  for (const f of design.filters) {
    if (!f.enabled) continue;
    const def = FILTERS[f.type];
    if (!def) continue;
    const params = { ...defaultsOf(f.type), ...f.params };
    const region = regionWeights(ctx, params);
    // a strip across the band: narrow the mask for this filter only
    const across = acrossWeights(ctx, params);
    const keep = across ? mask.slice() : null;
    if (across) for (let k = 0; k < mask.length; k++) mask[k] *= across[k % NV];
    def.apply(ctx, params, region);
    if (keep) mask.set(keep);
    normalsDirty = true;
  }

  // Inlay channels: keep a copy of the surface, then recess the metal under it.
  const inlayMeshes: RingBuild["inlayMeshes"] = [];
  for (const inlay of design.inlays) {
    const N = ctx.normals();
    const hw = Math.max(0.02, inlay.width) * Math.PI * 0.5;
    const pc = inlay.center * Math.PI;
    const soft = Math.min(0.08, hw * 0.4);
    const arcW = regionWeights(ctx, { regionCenter: inlay.arcCenter, regionSpan: inlay.arcSpan, regionFeather: 3 });
    const js: number[] = [];
    for (let j = 0; j < NV; j++) {
      let d = phi[j] - pc;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) <= hw + 1e-6) js.push(j);
    }
    js.sort((a, b) => {
      const da = Math.atan2(Math.sin(phi[a] - pc), Math.cos(phi[a] - pc));
      const db = Math.atan2(Math.sin(phi[b] - pc), Math.cos(phi[b] - pc));
      return da - db;
    });
    const is: number[] = [];
    for (let i = 0; i < NU; i++) if (arcW[i] > 0.5) is.push(i);
    const full = is.length === NU && !open;
    if (js.length >= 2 && is.length >= 2) {
      // order the arc so it is contiguous
      if (!full) {
        let start = 0;
        for (let q = 0; q < is.length; q++) {
          const prev = (is[q] - 1 + NU) % NU;
          if (arcW[prev] <= 0.5) { start = q; break; }
        }
        is.push(...is.splice(0, start));
      }
      // a closed loop repeats its first column at the end so the texture coordinates can run on
      // past the seam instead of jumping back to 0 inside one triangle
      if (full) is.push(is[0]);
      const nI = is.length, nJ = js.length;
      const ip = new Float32Array(nI * nJ * 3);
      const uv = new Float32Array(nI * nJ * 2);
      const inset = Math.min(0.03, inlay.depth * 0.1);
      for (let a = 0; a < nI; a++)
        for (let b = 0; b < nJ; b++) {
          const k = (is[a] * NV + js[b]) * 3;
          const o = (a * nJ + b) * 3;
          ip[o] = pos[k] - N[k] * inset;
          ip[o + 1] = pos[k + 1] - N[k + 1] * inset;
          ip[o + 2] = pos[k + 2] - N[k + 2] * inset;
        }
      // u: arc length along the middle row; v: distance across, centred on the middle row
      const mid = nJ >> 1;
      const dist = (o1: number, o2: number) => Math.hypot(ip[o1] - ip[o2], ip[o1 + 1] - ip[o2 + 1], ip[o1 + 2] - ip[o2 + 2]);
      let along = 0;
      for (let a = 0; a < nI; a++) {
        if (a > 0) along += dist((a * nJ + mid) * 3, ((a - 1) * nJ + mid) * 3);
        const vs = new Float32Array(nJ);
        for (let b = 1; b < nJ; b++) vs[b] = vs[b - 1] + dist((a * nJ + b) * 3, (a * nJ + b - 1) * 3);
        for (let b = 0; b < nJ; b++) {
          uv[(a * nJ + b) * 2] = along;
          uv[(a * nJ + b) * 2 + 1] = vs[b] - vs[mid];
        }
      }
      const segs = nI - 1;
      const idx = new Uint32Array(segs * (nJ - 1) * 6);
      let o = 0;
      for (let a = 0; a < segs; a++) {
        const a1 = a + 1;
        for (let b = 0; b < nJ - 1; b++) {
          const p0 = a * nJ + b, p1 = a1 * nJ + b, p2 = a1 * nJ + b + 1, p3 = a * nJ + b + 1;
          idx[o++] = p0; idx[o++] = p1; idx[o++] = p2;
          idx[o++] = p0; idx[o++] = p2; idx[o++] = p3;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(ip, 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      g.computeVertexNormals();
      const nr = g.attributes.normal.array as Float32Array;
      if (full) {
        // the duplicated seam column gets the averaged normal, so the shading has no crease
        const e = (nI - 1) * nJ * 3;
        for (let b = 0; b < nJ * 3; b++) nr[e + b] = nr[b] = (nr[b] + nr[e + b]) / 2;
      }
      inlayMeshes.push({ inlay, positions: ip, normals: nr, uvs: uv, index: idx, length: along, closed: full });
      g.dispose();
    }
    // recess the metal
    for (let i = 0; i < NU; i++) {
      const aw = arcW[i];
      if (aw <= 0) continue;
      for (let j = 0; j < NV; j++) {
        let d = phi[j] - pc;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        const w = (1 - smoothstep(hw - soft * 0.2, hw + soft, Math.abs(d))) * aw;
        if (w <= 0) continue;
        const k = (i * NV + j) * 3;
        pos[k] -= N[k] * inlay.depth * w;
        pos[k + 1] -= N[k + 1] * inlay.depth * w;
        pos[k + 2] -= N[k + 2] * inlay.depth * w;
      }
    }
    normalsDirty = true;
  }

  const normals = ctx.normals().slice();
  const extras: RingBuild["extras"] = [];
  if (open && (s.post ?? 0) > 0) {
    // ear post: a thin wire along the hoop's centre line, bridging the gap into both rounded ends
    const r = (s.post ?? 0.8) / 2;
    const end = thicknessAt(s, gapAt);
    const Rm = R + end.T / 2;
    const reach = (gapRad / 2) + (Math.max(end.W, end.T) * 0.45) / Rm;
    extras.push(tube((t) => {
      const a = gapAt - reach + t * reach * 2;
      return new THREE.Vector3(Math.cos(a) * Rm, Math.sin(a) * Rm, 0);
    }, r, 48, 14));
  }
  if (ow) extras.push(openworkMesh(ow, s.innerDiameter / 2 + s.topThickness / 2, res === "export" || res === "high"));
  if (sp && !strandOf) {
    // the other strand of each shoulder: an open piece over the split, ends hidden in the band
    const Rm = R + Tb / 2;
    for (const side of [1, -1]) {
      const mid = Math.PI / 2 + side * (sp.from + sp.to) / 2;
      const half = (sp.from - sp.to) / 2 + 0.06;
      const shape = { ...design.shape, gap: (Math.PI * 2 - half * 2) * Rm, gapAt: ((mid + Math.PI) * 180) / Math.PI, openwork: undefined };
      const b = buildRing({ ...design, shape, inlays: [] }, res, time, { side: -1 });
      extras.push({ positions: b.positions, normals: b.normals, index: b.index });
    }
  }
  const out: RingBuild = { NU, NV, open, theta0, span, taper, extras, positions: pos, normals, index: gridIndex(NU, NV, open), inlayMeshes, ctx };
  const hollow = strandOf || design.kind === "hoops" ? null : hollowOf(design.shape);
  if (hollow && hollowBand(out, design, hollow, (u, v) => sampleSurface(out, u, v), wid)) {
    gridNormals(NU, NV, pos, normals, open);
    out.hollowWall = hollow.wall;
  }
  return out;
}

/** A closed tube (with flat end caps) along path(t), t in 0..1. */
export function tube(path: (t: number) => THREE.Vector3, r: number, segs: number, sides: number) {
  const rings = segs + 1;
  const n = rings * sides + 2;
  const pos = new Float32Array(n * 3);
  const up = new THREE.Vector3(0, 0, 1);
  for (let a = 0; a < rings; a++) {
    const t = a / segs;
    const p = path(t);
    const tan = path(Math.min(1, t + 1e-3)).sub(path(Math.max(0, t - 1e-3))).normalize();
    // any reference direction not along the path works (a stud post runs straight along Z)
    const ref = Math.abs(tan.dot(up)) > 0.9 ? new THREE.Vector3(1, 0, 0) : up;
    const nx = new THREE.Vector3().crossVectors(tan, ref).normalize();
    const ny = new THREE.Vector3().crossVectors(nx, tan).normalize();
    for (let b = 0; b < sides; b++) {
      const ang = (b / sides) * Math.PI * 2;
      const q = (a * sides + b) * 3;
      pos[q] = p.x + (nx.x * Math.cos(ang) + ny.x * Math.sin(ang)) * r;
      pos[q + 1] = p.y + (nx.y * Math.cos(ang) + ny.y * Math.sin(ang)) * r;
      pos[q + 2] = p.z + (nx.z * Math.cos(ang) + ny.z * Math.sin(ang)) * r;
    }
  }
  const c0 = rings * sides, c1 = c0 + 1;
  const p0 = path(0), p1 = path(1);
  pos.set([p0.x, p0.y, p0.z], c0 * 3);
  pos.set([p1.x, p1.y, p1.z], c1 * 3);
  const idx: number[] = [];
  for (let a = 0; a < segs; a++)
    for (let b = 0; b < sides; b++) {
      const b1 = (b + 1) % sides;
      const i0 = a * sides + b, i1 = a * sides + b1, i2 = (a + 1) * sides + b1, i3 = (a + 1) * sides + b;
      idx.push(i0, i2, i1, i0, i3, i2);
    }
  for (let b = 0; b < sides; b++) {
    const b1 = (b + 1) % sides;
    idx.push(c0, b, b1);
    idx.push(c1, segs * sides + b1, segs * sides + b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  // smooth normals on the sides; the caps are hidden inside the hoop's ends
  g.computeVertexNormals();
  const out = { positions: pos, normals: g.attributes.normal.array as Float32Array, index: new Uint32Array(idx) };
  g.dispose();
  return out;
}

export function defaultsOf(type: string) {
  const def = FILTERS[type];
  const out: Record<string, number | boolean | string> = {};
  if (!def) return out;
  for (const p of def.params) out[p.key] = p.default;
  out.regionCenter = 90;
  out.regionSpan = 360;
  out.regionAcross = "all";
  out.regionAcrossWidth = 0.35;
  out.regionFeather = 40;
  return out;
}

/** Fractional grid column for u (the angle around, as a fraction of a turn). Clamped to the metal on open pieces. */
export function uToCol(b: RingBuild, u: number) {
  const uu = ((u % 1) + 1) % 1;
  if (!b.open) return uu * b.NU;
  const TAU = Math.PI * 2;
  const a = (((uu * TAU - b.theta0) % TAU) + TAU) % TAU;
  if (a > b.span) return a - b.span < (TAU - b.span) / 2 ? b.NU - 1.001 : 0; // in the gap: nearest end
  return Math.min(b.NU - 1.001, (a / b.span) * (b.NU - 1));
}

/** u (fraction of a turn) of grid column i. */
export function colToU(b: RingBuild, i: number) {
  if (!b.open) return i / b.NU;
  const u = (b.theta0 + (i / (b.NU - 1)) * b.span) / (Math.PI * 2);
  return ((u % 1) + 1) % 1;
}

/** Sample position/normal on the deformed grid at (u, v); v in -0.5..0.5 maps to phi. */
export function sampleSurface(b: RingBuild, u: number, v: number) {
  const { NU, NV, positions: p, normals: nn } = b;
  const fu = uToCol(b, u);
  // a plate's rows run from the front centre (v = 0) out and round to the back centre (|v| = 0.5)
  const fv = b.plate ? Math.min(1, Math.abs(v) * 2) * (NV - 1.001) : (((v % 1) + 1) % 1) * NV;
  const i0 = Math.floor(fu), j0 = Math.floor(fv);
  const tu = fu - i0, tv = fv - j0;
  const i1 = b.open ? Math.min(i0 + 1, NU - 1) : (i0 + 1) % NU, j1 = b.plate ? Math.min(j0 + 1, NV - 1) : (j0 + 1) % NV;
  const ks = [(i0 * NV + j0) * 3, (i1 * NV + j0) * 3, (i0 * NV + j1) * 3, (i1 * NV + j1) * 3];
  const ws = [(1 - tu) * (1 - tv), tu * (1 - tv), (1 - tu) * tv, tu * tv];
  const pos = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let q = 0; q < 4; q++) {
    pos.x += p[ks[q]] * ws[q]; pos.y += p[ks[q] + 1] * ws[q]; pos.z += p[ks[q] + 2] * ws[q];
    nrm.x += nn[ks[q]] * ws[q]; nrm.y += nn[ks[q] + 1] * ws[q]; nrm.z += nn[ks[q] + 2] * ws[q];
  }
  nrm.normalize();
  // tangent along the ring (increasing theta)
  const th = u * Math.PI * 2;
  const tangent = new THREE.Vector3(-Math.sin(th), Math.cos(th), 0);
  return { pos, nrm, tangent };
}

/** Grid cell → (u, v). Used when the user drags a stone over the band. */
export function faceToUV(b: RingBuild, faceIndex: number) {
  if (b.plate) {
    const k = b.index[Math.min(b.index.length - 1, faceIndex * 3 + 1)];
    return { u: colToU(b, Math.floor(k / b.NV)), v: ((k % b.NV) / (b.NV - 1)) / 2 };
  }
  const cell = Math.floor(faceIndex / 2);
  const i = Math.floor(cell / b.NV), j = cell % b.NV;
  let v = (j + 0.5) / b.NV;
  if (v > 0.5) v -= 1;
  return { u: colToU(b, Math.min(b.NU - 1, i + 0.5)), v };
}

const _tri = new THREE.Triangle();
const _bary = new THREE.Vector3();
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vc = new THREE.Vector3();
const wrapNear = (x: number, ref: number) => x - Math.round(x - ref);

/** Exact (u, v) of a hit point inside a grid triangle (barycentric, not snapped to cells). */
export function hitToUV(b: RingBuild, faceIndex: number, point: THREE.Vector3) {
  const { NV, positions: p, index } = b;
  if (faceIndex * 3 + 2 >= index.length) return faceToUV(b, faceIndex);
  const ks = [index[faceIndex * 3], index[faceIndex * 3 + 1], index[faceIndex * 3 + 2]];
  const vs = [_va, _vb, _vc];
  const us: number[] = [], ws: number[] = [];
  for (let q = 0; q < 3; q++) {
    const k = ks[q];
    vs[q].set(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
    const u = colToU(b, Math.floor(k / NV)), v = b.plate ? ((k % NV) / (NV - 1)) / 2 : (k % NV) / NV;
    us.push(q ? wrapNear(u, us[0]) : u);
    ws.push(q ? wrapNear(v, ws[0]) : v);
  }
  _tri.set(_va, _vb, _vc).getBarycoord(point, _bary);
  let u = us[0] * _bary.x + us[1] * _bary.y + us[2] * _bary.z;
  let v = ws[0] * _bary.x + ws[1] * _bary.y + ws[2] * _bary.z;
  u = ((u % 1) + 1) % 1;
  if (b.plate) {
    // the face centres belong to every column: take the angle from the point itself
    u = (((Math.atan2(point.y, point.x) / (Math.PI * 2)) % 1) + 1) % 1;
    return { u, v: Math.max(0, Math.min(0.5, v)) };
  }
  v = ((v % 1) + 1) % 1;
  if (v > 0.5) v -= 1;
  return { u, v };
}

/**
 * Closest grid point to a ray, for when the pointer slides off the band during a drag.
 * Prefers points facing the camera and near the stone's current spot, so it never jumps
 * through the hole to the far side.
 */
export function nearestUVToRay(b: RingBuild, ray: THREE.Ray, near: { u: number; v: number }) {
  const { NU, NV, positions: p, normals: n } = b;
  const pt = new THREE.Vector3();
  let best = Infinity, bi = 0, bj = 0;
  for (let i = 0; i < NU; i++) {
    let du = Math.abs(colToU(b, i) - near.u);
    du = Math.min(du, 1 - du);
    for (let j = 0; j < NV; j++) {
      const k = (i * NV + j) * 3;
      const facing = n[k] * ray.direction.x + n[k + 1] * ray.direction.y + n[k + 2] * ray.direction.z;
      if (facing > 0.15) continue;
      pt.set(p[k], p[k + 1], p[k + 2]);
      let dv: number;
      if (b.plate) dv = Math.abs(j / (NV - 1) / 2 - Math.abs(near.v));
      else {
        dv = Math.abs(j / NV - (((near.v % 1) + 1) % 1));
        dv = Math.min(dv, 1 - dv);
      }
      const score = ray.distanceSqToPoint(pt) + 40 * (du * du + dv * dv);
      if (score < best) { best = score; bi = i; bj = j; }
    }
  }
  if (b.plate) return { u: colToU(b, bi), v: bj / (NV - 1) / 2 };
  let v = bj / NV;
  if (v > 0.5) v -= 1;
  return { u: colToU(b, bi), v };
}

/** Signed volume of a closed indexed mesh, mm³. */
export function meshVolume(p: ArrayLike<number>, idx: ArrayLike<number> | null) {
  let v = 0;
  const count = idx ? idx.length : p.length / 3;
  for (let t = 0; t < count; t += 3) {
    const a = (idx ? idx[t] : t) * 3, b = (idx ? idx[t + 1] : t + 1) * 3, c = (idx ? idx[t + 2] : t + 2) * 3;
    v +=
      p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) -
      p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) +
      p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

/**
 * Approximate minimum wall thickness (mm). For each cross-section: the lowest point of its
 * outer half (deepest dent) measured from its innermost point. Works after twists too.
 */
export function minWall(b: RingBuild) {
  if (b.bodyless !== undefined) return b.bodyless;
  if (b.plate) return plateMinWall(b);
  const hw = b.hollowWall ?? Infinity;
  const { NU, NV, positions: p } = b;
  let min = Infinity;
  const rho = new Float32Array(NV);
  for (let i = 0; i < NU; i += 2) {
    if (b.taper[i] < 0.995) continue; // the rounded ends of an open piece thin out on purpose
    let lo = Infinity, hi = -Infinity, zMin = Infinity, zMax = -Infinity;
    for (let j = 0; j < NV; j++) {
      const k = (i * NV + j) * 3;
      const r = Math.hypot(p[k], p[k + 1]);
      rho[j] = r;
      if (r < lo) lo = r;
      if (r > hi) hi = r;
      zMin = Math.min(zMin, p[k + 2]);
      zMax = Math.max(zMax, p[k + 2]);
    }
    const mid = (lo + hi) / 2, zc = (zMin + zMax) / 2, zr = (zMax - zMin) * 0.3;
    for (let j = 0; j < NV; j++) {
      const k = (i * NV + j) * 3;
      if (rho[j] < mid || Math.abs(p[k + 2] - zc) > zr) continue;
      min = Math.min(min, rho[j] - lo);
    }
  }
  return Math.min(min, hw);
}
