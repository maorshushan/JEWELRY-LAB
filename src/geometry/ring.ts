import * as THREE from "three";
import type { Design, Inlay, ShapeParams } from "../types";
import { FILTERS, regionWeights, type RingCtx } from "./filters";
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
  const [NU, NV] = RESOLUTIONS[res];
  const T = Math.max(s.thickness, s.topThickness), W = Math.max(s.width, s.topWidth);
  const around = (Math.PI * 2 * (s.innerDiameter / 2 + T)) / NU;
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
  positions: Float32Array;
  normals: Float32Array;
  index: Uint32Array;
  inlayMeshes: { inlay: Inlay; positions: Float32Array; normals: Float32Array; index: Uint32Array }[];
  ctx: RingCtx;
}

const indexCache = new Map<string, Uint32Array>();
function gridIndex(NU: number, NV: number) {
  const key = NU + "x" + NV;
  let idx = indexCache.get(key);
  if (idx) return idx;
  idx = new Uint32Array(NU * NV * 6);
  let o = 0;
  for (let i = 0; i < NU; i++) {
    const i1 = (i + 1) % NU;
    for (let j = 0; j < NV; j++) {
      const j1 = (j + 1) % NV;
      const a = i * NV + j, b = i1 * NV + j, c = i1 * NV + j1, d = i * NV + j1;
      idx[o++] = a; idx[o++] = b; idx[o++] = c;
      idx[o++] = a; idx[o++] = c; idx[o++] = d;
    }
  }
  indexCache.set(key, idx);
  return idx;
}

/** Periodic central-difference normals on the (theta, phi) grid. */
export function gridNormals(NU: number, NV: number, p: Float32Array, out: Float32Array) {
  for (let i = 0; i < NU; i++) {
    const ip = ((i + 1) % NU) * NV, im = ((i - 1 + NU) % NU) * NV, ic = i * NV;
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

export function buildRing(design: Design, res: Resolution, time = 0): RingBuild {
  const s = design.shape;
  const R = s.innerDiameter / 2;
  const [NU, NV] = gridSize(s, res);
  const n = NU * NV;
  const base = new Float32Array(n * 3);
  const theta = new Float32Array(NU), phi = new Float32Array(NV);
  const thick = new Float32Array(NU), wid = new Float32Array(NU);
  const prof = resampledProfile(s, NV);
  for (let j = 0; j < NV; j++) phi[j] = (j / NV) * Math.PI * 2;
  for (let i = 0; i < NU; i++) {
    const th = (i / NU) * Math.PI * 2;
    theta[i] = th;
    const { T, W } = thicknessAt(s, th);
    thick[i] = T;
    wid[i] = W;
    const c = Math.cos(th), sn = Math.sin(th);
    for (let j = 0; j < NV; j++) {
      const rho = R + prof[j * 2] * T;
      const k = (i * NV + j) * 3;
      base[k] = rho * c;
      base[k + 1] = rho * sn;
      base[k + 2] = prof[j * 2 + 1] * W * 0.5;
    }
  }
  // Signet face: shave the top flat
  if (s.flatTop > 0) {
    const yc = R + s.topThickness - s.flatTop;
    for (let q = 0; q < n; q++) if (base[q * 3 + 1] > yc) base[q * 3 + 1] = yc;
  }
  const baseN = new Float32Array(n * 3);
  gridNormals(NU, NV, base, baseN);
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
    normals() {
      if (normalsDirty) {
        gridNormals(NU, NV, pos, curN);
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
    def.apply(ctx, params, region);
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
    const full = is.length === NU;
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
      const nI = is.length, nJ = js.length;
      const ip = new Float32Array(nI * nJ * 3);
      const inset = Math.min(0.03, inlay.depth * 0.1);
      for (let a = 0; a < nI; a++)
        for (let b = 0; b < nJ; b++) {
          const k = (is[a] * NV + js[b]) * 3;
          const o = (a * nJ + b) * 3;
          ip[o] = pos[k] - N[k] * inset;
          ip[o + 1] = pos[k + 1] - N[k + 1] * inset;
          ip[o + 2] = pos[k + 2] - N[k + 2] * inset;
        }
      const segs = full ? nI : nI - 1;
      const idx = new Uint32Array(segs * (nJ - 1) * 6);
      let o = 0;
      for (let a = 0; a < segs; a++) {
        const a1 = (a + 1) % nI;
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
      inlayMeshes.push({ inlay, positions: ip, normals: g.attributes.normal.array as Float32Array, index: idx });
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
  return { NU, NV, positions: pos, normals, index: gridIndex(NU, NV), inlayMeshes, ctx };
}

export function defaultsOf(type: string) {
  const def = FILTERS[type];
  const out: Record<string, number | boolean | string> = {};
  if (!def) return out;
  for (const p of def.params) out[p.key] = p.default;
  out.regionCenter = 90;
  out.regionSpan = 360;
  out.regionFeather = 40;
  return out;
}

/** Sample position/normal on the deformed grid at (u, v); v in -0.5..0.5 maps to phi. */
export function sampleSurface(b: RingBuild, u: number, v: number) {
  const { NU, NV, positions: p, normals: nn } = b;
  const fu = (((u % 1) + 1) % 1) * NU;
  const fv = (((v % 1) + 1) % 1) * NV;
  const i0 = Math.floor(fu), j0 = Math.floor(fv);
  const tu = fu - i0, tv = fv - j0;
  const i1 = (i0 + 1) % NU, j1 = (j0 + 1) % NV;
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
  const cell = Math.floor(faceIndex / 2);
  const i = Math.floor(cell / b.NV), j = cell % b.NV;
  let v = (j + 0.5) / b.NV;
  if (v > 0.5) v -= 1;
  return { u: (i + 0.5) / b.NU, v };
}

const _tri = new THREE.Triangle();
const _bary = new THREE.Vector3();
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vc = new THREE.Vector3();
const wrapNear = (x: number, ref: number) => x - Math.round(x - ref);

/** Exact (u, v) of a hit point inside a grid triangle (barycentric, not snapped to cells). */
export function hitToUV(b: RingBuild, faceIndex: number, point: THREE.Vector3) {
  const { NU, NV, positions: p, index } = b;
  if (faceIndex * 3 + 2 >= NU * NV * 6) return faceToUV(b, faceIndex);
  const ks = [index[faceIndex * 3], index[faceIndex * 3 + 1], index[faceIndex * 3 + 2]];
  const vs = [_va, _vb, _vc];
  const us: number[] = [], ws: number[] = [];
  for (let q = 0; q < 3; q++) {
    const k = ks[q];
    vs[q].set(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]);
    const u = Math.floor(k / NV) / NU, v = (k % NV) / NV;
    us.push(q ? wrapNear(u, us[0]) : u);
    ws.push(q ? wrapNear(v, ws[0]) : v);
  }
  _tri.set(_va, _vb, _vc).getBarycoord(point, _bary);
  let u = us[0] * _bary.x + us[1] * _bary.y + us[2] * _bary.z;
  let v = ws[0] * _bary.x + ws[1] * _bary.y + ws[2] * _bary.z;
  u = ((u % 1) + 1) % 1;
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
    let du = Math.abs(i / NU - near.u);
    du = Math.min(du, 1 - du);
    for (let j = 0; j < NV; j++) {
      const k = (i * NV + j) * 3;
      const facing = n[k] * ray.direction.x + n[k + 1] * ray.direction.y + n[k + 2] * ray.direction.z;
      if (facing > 0.15) continue;
      pt.set(p[k], p[k + 1], p[k + 2]);
      let dv = Math.abs(j / NV - (((near.v % 1) + 1) % 1));
      dv = Math.min(dv, 1 - dv);
      const score = ray.distanceSqToPoint(pt) + 40 * (du * du + dv * dv);
      if (score < best) { best = score; bi = i; bj = j; }
    }
  }
  let v = bj / NV;
  if (v > 0.5) v -= 1;
  return { u: bi / NU, v };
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
  const { NU, NV, positions: p } = b;
  let min = Infinity;
  const rho = new Float32Array(NV);
  for (let i = 0; i < NU; i += 2) {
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
  return min;
}
