import * as THREE from "three";
import type { Design, HollowParams, ShapeParams } from "../types";
import { getCut } from "../gems/cuts";
import { girdleHeight } from "./settings";
import { smoothstep } from "./noise";
import type { RingBuild } from "./ring";

// Hollowing takes metal out of the inside of a band, or the back of a plate, to make the piece
// lighter. The hollow follows the outer surface at a fixed wall, so filters and domes keep their
// metal, and stops short of the edges (rails on a band, a rim on a plate). Under a stone it stays
// deeper than the stone's culet and the feet of its setting, plus the wall.

export const HOLLOW_DEFAULT: HollowParams = { enabled: false, wall: 0.8 };

export function hollowOf(s: ShapeParams): HollowParams | null {
  if (!s.hollow?.enabled) return null;
  const h = { ...HOLLOW_DEFAULT, ...s.hollow };
  return { ...h, wall: THREE.MathUtils.clamp(h.wall, 0.4, 3) };
}

/** A place the hollow must keep clear of: around p (on the surface), within r, metal goes `depth` deep. */
interface Keep { p: THREE.Vector3; r: number; depth: number }

type Sampler = (u: number, v: number) => { pos: THREE.Vector3; nrm: THREE.Vector3; tangent: THREE.Vector3 };

function stoneKeeps(design: Design, sample: Sampler): Keep[] {
  const keeps: Keep[] = [];
  for (const st of design.stones) {
    if (st.hidden) continue;
    const cut = getCut(st.cut);
    const culet = girdleHeight(st, cut) + cut.bottom * st.size;
    // prongs and bezels run 0.6 mm into the surface
    const depth = Math.max(0.6, -culet);
    const r = (st.size * Math.max(1, cut.length)) / 2 + 0.5;
    for (const twin of st.mirror ? [false, true] : [false]) {
      const { pos, nrm, tangent } = sample(twin ? 0.5 - st.u : st.u, st.v);
      const x = tangent.clone().addScaledVector(nrm, -tangent.dot(nrm)).normalize();
      const z = new THREE.Vector3().crossVectors(x, nrm).normalize();
      const p = pos.clone().addScaledVector(x, (twin ? -1 : 1) * (st.ox ?? 0)).addScaledVector(z, st.oz ?? 0);
      keeps.push({ p, r, depth });
    }
  }
  return keeps;
}

/** How deep the metal must stay under the surface point q, given the keeps. */
function keptDepth(keeps: Keep[], q: THREE.Vector3) {
  let d = 0;
  for (const k of keeps) {
    const dist = q.distanceTo(k.p);
    if (dist < k.r + 1.2) d = Math.max(d, k.depth * (1 - smoothstep(k.r, k.r + 1.2, dist)));
  }
  return d;
}

/**
 * Band: a channel along the inside. Its floor runs `wall` under the outer surface; rails as wide
 * as the wall stay at full thickness along both edges.
 */
export function hollowBand(b: RingBuild, design: Design, h: HollowParams, sample: Sampler, wid: Float32Array) {
  const { NU, NV, positions: p, taper } = b;
  const baseN = b.ctx.baseN;
  const keeps = stoneKeeps(design, sample);
  const wall = h.wall;
  const outer: { z: number; r: number }[] = [];
  const q = new THREE.Vector3();
  let changed = false;
  for (let i = 0; i < NU; i++) {
    const wt = smoothstep(0.9, 0.995, taper[i]);
    if (wt <= 0) continue;
    const th = b.open ? b.theta0 + (i / (NU - 1)) * b.span : (i / NU) * Math.PI * 2;
    const c = Math.cos(th), s = Math.sin(th);
    outer.length = 0;
    let zMin = Infinity, zMax = -Infinity;
    for (let j = 0; j < NV; j++) {
      const k = (i * NV + j) * 3;
      const radial = baseN[k] * c + baseN[k + 1] * s;
      const z = p[k + 2];
      zMin = Math.min(zMin, z);
      zMax = Math.max(zMax, z);
      if (radial > 0.3) outer.push({ z, r: p[k] * c + p[k + 1] * s });
    }
    if (outer.length < 2) continue;
    outer.sort((a, b2) => a.z - b2.z);
    const outerAt = (z: number) => {
      if (z <= outer[0].z) return outer[0].r;
      for (let m = 1; m < outer.length; m++)
        if (z <= outer[m].z) {
          const a = outer[m - 1], e = outer[m];
          return a.r + ((e.r - a.r) * (z - a.z)) / Math.max(1e-6, e.z - a.z);
        }
      return outer[outer.length - 1].r;
    };
    const zc = (zMin + zMax) / 2;
    const hc = Math.min(wid[i], zMax - zMin) / 2 - wall;
    if (hc < 0.3) continue;
    const soft = Math.min(0.45, hc * 0.5);
    for (let j = 0; j < NV; j++) {
      const k = (i * NV + j) * 3;
      const radial = baseN[k] * c + baseN[k + 1] * s;
      if (radial > -0.3) continue;
      const z = p[k + 2];
      const w = (1 - smoothstep(hc - soft, hc, Math.abs(z - zc))) * wt;
      if (w <= 0) continue;
      const rIn = p[k] * c + p[k + 1] * s;
      const rOut = outerAt(z);
      q.set(rOut * c, rOut * s, z);
      const target = rOut - wall - keptDepth(keeps, q);
      const lift = Math.max(0, target - rIn) * w;
      if (lift <= 0) continue;
      p[k] += c * lift;
      p[k + 1] += s * lift;
      changed = true;
    }
  }
  return changed;
}

/**
 * Plate: a recess in the back, `wall` behind the front, inside a rim along the edge. The metal
 * stays whole round an ear post.
 */
export function hollowPlate(
  b: RingBuild, design: Design, h: HollowParams, sample: Sampler, faceRows: number, post: { x: number; y: number; r: number } | null,
) {
  const { NU, NV, positions: p } = b;
  const keeps = stoneKeeps(design, sample);
  const wall = h.wall;
  const rim = Math.max(0.8, wall);
  const soft = 0.45;
  const q = new THREE.Vector3();
  let changed = false;
  // the outline of the back face, to measure the rim square to the edge (corners and notches too)
  const ex = new Float32Array(NU), ey = new Float32Array(NU);
  for (let i = 0; i < NU; i++) {
    const e = (i * NV + (NV - 1 - faceRows)) * 3;
    ex[i] = p[e];
    ey[i] = p[e + 1];
  }
  const toEdge = (x: number, y: number) => {
    let best = Infinity;
    for (let i = 0; i < NU; i++) {
      const i1 = (i + 1) % NU;
      const dx = ex[i1] - ex[i], dy = ey[i1] - ey[i];
      const t = Math.max(0, Math.min(1, ((x - ex[i]) * dx + (y - ey[i]) * dy) / Math.max(1e-9, dx * dx + dy * dy)));
      best = Math.min(best, Math.hypot(x - ex[i] - dx * t, y - ey[i] - dy * t));
    }
    return best;
  };
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j <= faceRows; j++) {
      const f = (i * NV + j) * 3, k = (i * NV + (NV - 1 - j)) * 3;
      let w = smoothstep(rim, rim + soft, toEdge(p[k], p[k + 1]));
      if (post) {
        const d = Math.hypot(p[k] - post.x, p[k + 1] - post.y);
        w *= smoothstep(post.r, post.r + soft, d);
      }
      if (w <= 0) continue;
      q.set(p[f], p[f + 1], p[f + 2]);
      const target = p[f + 2] - wall - keptDepth(keeps, q);
      const lift = Math.max(0, target - p[k + 2]) * w;
      if (lift <= 0) continue;
      p[k + 2] += lift;
      changed = true;
    }
  }
  return changed;
}
