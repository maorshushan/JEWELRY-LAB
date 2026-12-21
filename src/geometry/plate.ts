import * as THREE from "three";
import type { Design, Outline, PlateParams, ShapeParams } from "../types";
import { FILTERS, regionWeights, type RingCtx } from "./filters";
import { smoothstep } from "./noise";
import { openworkField, openworkMesh, openworkOf, openworkPieces } from "./openwork";
import { RESOLUTIONS, defaultsOf, sampleSurface, tube, type Resolution, type RingBuild } from "./ring";
import { hollowOf, hollowPlate } from "./hollow";

/**
 * Pendants and stud/drop earrings: a solid plate rather than a band.
 *
 * The plate is built on the same kind of grid as a ring so stones, filters, export and weight
 * all work on it. Columns go around the outline (theta, 90° = top). Rows run along the
 * cross-section from the centre of the front face, out to the rounded edge, around it, and
 * back across the back face to its centre. The first and last rows collapse to a point (the
 * centres of the faces); the mesh uses one vertex for each, so it is closed and watertight.
 * The plate lies in the XY plane facing +Z, standing upright like a ring, with its top at +Y.
 */

export const DEFAULT_PLATE: PlateParams = {
  outline: "circle", width: 16, thickness: 1.4, dome: 0.6, backDome: 0, edge: 0.7,
  fitting: "loop", wire: 1, loopSize: 4,
};
export const plateOf = (s: ShapeParams): PlateParams => ({ ...DEFAULT_PLATE, ...(s.plate ?? {}) });

// ---- outlines --------------------------------------------------------------------------------

type Inside = (x: number, y: number) => boolean;
const polar = (r: (a: number) => number): Inside => (x, y) => Math.hypot(x, y) <= r(Math.atan2(y, x));

const SHAPES: Record<Outline, Inside> = {
  circle: (x, y) => x * x + y * y <= 1,
  oval: (x, y) => x * x + y * y <= 1,
  heart: (x, y) => {
    const a = x * x + y * y - 1;
    return a * a * a - x * x * y * y * y <= 0;
  },
  drop: (x, y) => y >= -1 && y <= 1 && Math.abs(x) <= Math.sqrt(Math.max(0, 1 - y * y)) * Math.pow((1 - y) / 2, 0.55),
  cushion: (x, y) => x ** 4 + y ** 4 <= 1,
  hexagon: (x, y) => {
    const ax = Math.abs(x), ay = Math.abs(y);
    return ax <= 0.866 && 0.5 * ax + 0.866 * ay <= 0.866;
  },
  shield: (x, y) => {
    if (y > 1 || y < -1 || Math.abs(x) > 1) return false;
    if (y >= 0) return true;
    return Math.abs(x) <= Math.pow(1 - Math.pow(-y, 1.7), 0.7);
  },
  star: polar((a) => 0.5 + 0.5 * Math.pow(0.5 + 0.5 * Math.cos(5 * (a - Math.PI / 2)), 2.2)),
  flower: polar((a) => 0.68 + 0.32 * Math.abs(Math.cos(3 * (a - Math.PI / 2)))),
  bar: (x, y) => {
    const r = 0.45;
    const dx = Math.max(Math.abs(x) - (1 - r), 0), dy = Math.max(Math.abs(y) - (1 - r) * 0.92, 0);
    return Math.abs(x) <= 1 && Math.abs(y) <= 1 && dx * dx + dy * dy <= r * r;
  },
};

/** Bounding box of each outline in its own coordinates, so it can be fitted to width × height. */
const boxCache = new Map<Outline, { cx: number; cy: number; hx: number; hy: number }>();
function outlineBox(o: Outline) {
  const hit = boxCache.get(o);
  if (hit) return hit;
  const f = SHAPES[o];
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const N = 600, L = 1.6;
  for (let a = 0; a <= N; a++)
    for (let b = 0; b <= N; b++) {
      const x = -L + (2 * L * a) / N, y = -L + (2 * L * b) / N;
      if (!f(x, y)) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  const box = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hx: (x1 - x0) / 2, hy: (y1 - y0) / 2 };
  boxCache.set(o, box);
  return box;
}

/** Distance (mm) from the plate centre to its outline at angle a, for a W × H plate. */
function outlineRadius(o: Outline, W: number, H: number, a: number) {
  const f = SHAPES[o], b = outlineBox(o);
  const inside = (r: number) => f(b.cx + ((Math.cos(a) * r) / (W / 2)) * b.hx, b.cy + ((Math.sin(a) * r) / (H / 2)) * b.hy);
  const max = Math.hypot(W, H);
  const step = max / 200;
  let r = 0;
  while (r < max && inside(r + step)) r += step;
  let lo = r, hi = r + step;
  for (let k = 0; k < 24; k++) {
    const m = (lo + hi) / 2;
    if (inside(m)) lo = m;
    else hi = m;
  }
  return lo;
}

/** Highest point of the outline above x (mm), for a loop or hook moved sideways. */
function topAt(o: Outline, W: number, H: number, x: number) {
  let best = -Infinity, near = Infinity, nearY = 0;
  for (let k = 0; k <= 720; k++) {
    const a = (k / 720) * Math.PI; // the upper half
    const r = outlineRadius(o, W, H, a), px = r * Math.cos(a), py = r * Math.sin(a);
    if (Math.abs(px - x) < 0.25) best = Math.max(best, py);
    if (Math.abs(px - x) < near) { near = Math.abs(px - x); nearY = py; }
  }
  return Number.isFinite(best) ? best : nearY;
}

/**
 * Whether the loop, post or hook actually meets the metal: it can miss when it is moved off the
 * piece, or when an openwork body has nothing where it attaches. Returns a message, or null.
 */
/** How many separate pieces a piece's openwork falls into (1 when it is off or in one piece; 0 when empty). */
export function openworkPiecesOf(s: ShapeParams, plate: boolean) {
  const o = openworkOf(s);
  if (!o.enabled) return 1;
  // on a band left whole under it, every piece rests on the metal
  if (!plate && !o.cutBand && o.lift <= 0) return Math.min(1, openworkPieces(o));
  return openworkPieces(plate ? { ...o, size: plateOf(s).width, across: s.innerDiameter, lift: 0, flat: true } : o);
}

export function fittingProblem(s: ShapeParams): string | null {
  const p = plateOf(s);
  if (p.fitting === "none") return null;
  const H = Math.max(2, s.innerDiameter), W = Math.max(2, p.width);
  const fx = p.fitX ?? 0, fy = p.fitY ?? 0, wr = Math.max(0.3, p.wire) / 2;
  const ow = s.openwork?.enabled ? { ...openworkOf(s), size: W, across: H, flat: true } : null;
  const F = ow ? openworkField(ow) : null;
  // signed distance-ish: negative inside the metal
  const metal = (x: number, y: number) => {
    if (F) return F(x, -y);
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    return r - outlineRadius(p.outline, W, H, a);
  };
  if (p.fitting === "post") {
    if (metal(fx, fy) > -wr * 0.5) return ow ? "The post isn't on the openwork: there is no metal where it sits. Move it onto a line of the frame or motif, or pick a motif with a centre." : "The post is off the piece. Move it back onto the face.";
    return null;
  }
  const y0 = topAt(p.outline, W, H, fx) + fy;
  let best = Infinity;
  // the loop dips about 1.2 wire radii into the piece: look from its lowest point down a little
  for (let k = 0; k <= 16; k++) best = Math.min(best, metal(fx, y0 + wr * 0.5 - (k / 16) * wr * 3.5));
  if (best > 0) return `The ${p.fitting === "hook" ? "ear hook" : p.fitting === "bail" ? "bail" : "jump ring"} doesn't touch the metal. Move it down or sideways until it meets the piece.`;
  return null;
}

/** Outline radius per column, cached by shape and size. */
const radiusCache = new Map<string, Float32Array>();
function outlineRadii(o: Outline, W: number, H: number, NU: number) {
  const key = [o, W.toFixed(3), H.toFixed(3), NU].join(",");
  const hit = radiusCache.get(key);
  if (hit) return hit;
  const out = new Float32Array(NU);
  for (let i = 0; i < NU; i++) out[i] = outlineRadius(o, W, H, (i / NU) * Math.PI * 2);
  if (radiusCache.size > 32) radiusCache.clear();
  radiusCache.set(key, out);
  return out;
}

/** Face radius per column with sharp tips softened (never larger than the real one). */
function roundedRadii(ro: Float32Array, E: number, NU: number) {
  let a = new Float32Array(NU);
  for (let i = 0; i < NU; i++) a[i] = Math.max(0.05, ro[i] - E);
  const rf = a.slice();
  // a wide blur: corners (a cushion's, a hexagon's) would otherwise run a crease up the dome
  const h = Math.max(1, Math.round(NU / 14));
  for (let pass = 0; pass < 4; pass++) {
    const b = new Float32Array(NU);
    for (let i = 0; i < NU; i++) {
      let sum = 0;
      for (let d = -h; d <= h; d++) sum += a[(i + d + NU) % NU];
      b[i] = sum / (2 * h + 1);
    }
    a = b;
  }
  // soft minimum: round the tips, keep the notches (a heart's top) as they are
  for (let i = 0; i < NU; i++) {
    const k = 0.15 * rf[i];
    const x = a[i], y = rf[i];
    const hh = Math.max(0, Math.min(1, 0.5 + (0.5 * (y - x)) / k));
    a[i] = x * hh + y * (1 - hh) - k * hh * (1 - hh);
  }
  return a;
}

// ---- cross-section rows --------------------------------------------------------------------------

/** One row of the cross-section: how far out (fraction of the inner face radius, or on the edge) and how high. */
interface Row { kind: "front" | "edge" | "back"; rho: number; a: number }

function plateRows(p: PlateParams, avgR: number, cell: number, maxRows: number) {
  const T = Math.max(0.3, p.thickness);
  const E = Math.max(0.05, Math.min(1, Math.max(0, p.edge)) * T * 0.5);
  const hz = T / 2 - E;
  const faceLen = Math.max(1, avgR - E);
  const edgeLen = Math.PI * E + 2 * hz;
  const scale = Math.min(1, maxRows / ((2 * faceLen + edgeLen) / cell + 6));
  const Nf = Math.max(8, Math.round((faceLen / cell) * scale));
  const Na = Math.max(5, Math.round(((Math.PI / 2) * E) / cell * scale) + 3);
  const Nw = hz > 0.02 ? Math.max(2, Math.round((2 * hz) / cell * scale)) : 0;
  const rows: Row[] = [];
  for (let k = 0; k <= Nf; k++) rows.push({ kind: "front", rho: k / Nf, a: 0 });
  // edge: top arc (90° → 0°), wall, bottom arc (0° → −90°); `a` is the arc angle, wall uses rho for z
  for (let k = 1; k <= Na; k++) rows.push({ kind: "edge", rho: 0, a: (Math.PI / 2) * (1 - k / Na) });
  for (let k = 1; k < Nw; k++) rows.push({ kind: "edge", rho: 1 - (2 * k) / Nw, a: NaN });
  for (let k = 0; k < Na; k++) rows.push({ kind: "edge", rho: 0, a: -(Math.PI / 2) * (k / Na) });
  for (let k = Nf; k >= 0; k--) rows.push({ kind: "back", rho: k / Nf, a: 0 });
  return { rows, T, E, hz, Nf };
}

// ---- mesh helpers ----------------------------------------------------------------------------

const indexCache = new Map<string, Uint32Array>();
/** Quads between rows, fans into the two face centres (one shared vertex each: column 0's). */
function plateIndex(NU: number, NV: number) {
  const key = NU + "x" + NV;
  const hit = indexCache.get(key);
  if (hit) return hit;
  const idx = new Uint32Array(NU * (NV - 3) * 6 + NU * 6);
  let o = 0;
  const P0 = 0, P1 = NV - 1;
  for (let i = 0; i < NU; i++) {
    const i1 = (i + 1) % NU;
    // front centre fan
    idx[o++] = P0; idx[o++] = i * NV + 1; idx[o++] = i1 * NV + 1;
    for (let j = 1; j < NV - 2; j++) {
      const a = i * NV + j, b = i1 * NV + j, c = i1 * NV + j + 1, d = i * NV + j + 1;
      idx[o++] = a; idx[o++] = c; idx[o++] = b;
      idx[o++] = a; idx[o++] = d; idx[o++] = c;
    }
    // back centre fan
    idx[o++] = i1 * NV + NV - 2; idx[o++] = i * NV + NV - 2; idx[o++] = P1;
  }
  indexCache.set(key, idx);
  return idx;
}

/** Smooth vertex normals by area-weighted face normals; the unused centre copies follow column 0. */
function plateNormals(NU: number, NV: number, p: Float32Array, idx: Uint32Array, out: Float32Array) {
  out.fill(0);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const q of [a, b, c]) {
      out[q] += nx; out[q + 1] += ny; out[q + 2] += nz;
    }
  }
  for (let k = 0; k < out.length; k += 3) {
    const l = Math.hypot(out[k], out[k + 1], out[k + 2]) || 1;
    out[k] /= l; out[k + 1] /= l; out[k + 2] /= l;
  }
  for (let i = 1; i < NU; i++) {
    for (const j of [0, NV - 1]) {
      const k = (i * NV + j) * 3, k0 = j * 3;
      out[k] = out[k0]; out[k + 1] = out[k0 + 1]; out[k + 2] = out[k0 + 2];
    }
  }
}

/** A closed tube along a closed path (a torus when the path is a circle). */
function loopTube(path: (t: number) => THREE.Vector3, r: number, segs: number, sides: number) {
  const pos = new Float32Array(segs * sides * 3);
  for (let a = 0; a < segs; a++) {
    const t = a / segs;
    const p = path(t);
    const tan = path(t + 1e-3).sub(path(t - 1e-3)).normalize();
    // the loops lie in the YZ plane, so X is always perpendicular to them
    const nx = new THREE.Vector3(1, 0, 0);
    const ny = new THREE.Vector3().crossVectors(tan, nx).normalize();
    for (let b = 0; b < sides; b++) {
      const ang = (b / sides) * Math.PI * 2;
      const q = (a * sides + b) * 3;
      pos[q] = p.x + (nx.x * Math.cos(ang) + ny.x * Math.sin(ang)) * r;
      pos[q + 1] = p.y + (nx.y * Math.cos(ang) + ny.y * Math.sin(ang)) * r;
      pos[q + 2] = p.z + (nx.z * Math.cos(ang) + ny.z * Math.sin(ang)) * r;
    }
  }
  const idx: number[] = [];
  for (let a = 0; a < segs; a++) {
    const a1 = (a + 1) % segs;
    for (let b = 0; b < sides; b++) {
      const b1 = (b + 1) % sides;
      const i0 = a * sides + b, i1 = a * sides + b1, i2 = a1 * sides + b1, i3 = a1 * sides + b;
      idx.push(i0, i1, i2, i0, i2, i3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make sure it faces outwards
  let vol = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const A = idx[t] * 3, B = idx[t + 1] * 3, C = idx[t + 2] * 3;
    vol += pos[A] * (pos[B + 1] * pos[C + 2] - pos[B + 2] * pos[C + 1]) - pos[A + 1] * (pos[B] * pos[C + 2] - pos[B + 2] * pos[C]) + pos[A + 2] * (pos[B] * pos[C + 1] - pos[B + 1] * pos[C]);
  }
  const index = new Uint32Array(idx);
  const normals = g.attributes.normal.array as Float32Array;
  if (vol < 0) {
    for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
    for (let k = 0; k < normals.length; k++) normals[k] = -normals[k];
  }
  g.dispose();
  return { positions: pos, normals, index };
}

// ---- build -----------------------------------------------------------------------------------

export function plateGridSize(s: ShapeParams, res: Resolution): [number, number, number] {
  const p = plateOf(s);
  const [NU0, NV0] = RESOLUTIONS[res];
  const H = s.innerDiameter, W = p.width;
  const perim = (Math.PI * (W + H)) / 2;
  const NU = Math.round((NU0 * Math.min(1.6, Math.max(0.5, perim / 66))) / 4) * 4;
  return [NU, NV0 * 2, perim / NU];
}

export function buildPlate(design: Design, res: Resolution, time = 0): RingBuild {
  const s = design.shape;
  const p = plateOf(s);
  const H = Math.max(2, s.innerDiameter), W = Math.max(2, p.width);
  const [NU, maxRows, cell] = plateGridSize(s, res);
  const ro = outlineRadii(p.outline, W, H, NU);
  let avgR = 0;
  for (let i = 0; i < NU; i++) avgR += ro[i] / NU;
  const { rows, T, E, hz, Nf } = plateRows(p, avgR, cell, maxRows);
  const NV = rows.length;
  const n = NU * NV;
  const base = new Float32Array(n * 3);
  const theta = new Float32Array(NU), phi = new Float32Array(NV);
  const thick = new Float32Array(NU).fill(T), wid = new Float32Array(NU);
  for (let j = 0; j < NV; j++) phi[j] = (j / (NV - 1)) * Math.PI;
  const bulge = (rho: number) => Math.pow(Math.max(0, 1 - rho * rho), 1.5);
  // The dome's height lines are scaled copies of the outline, so a sharp tip (drop, star, heart)
  // would carry a crease from the tip right to the centre. Inside, follow a rounded outline that
  // only gives way to the real one near the edge.
  const rs = roundedRadii(ro, E, NU);
  for (let i = 0; i < NU; i++) {
    const th = (i / NU) * Math.PI * 2;
    theta[i] = th;
    wid[i] = 2 * ro[i];
    const c = Math.cos(th), sn = Math.sin(th);
    const rf = Math.max(0.05, ro[i] - E);
    for (let j = 0; j < NV; j++) {
      const r = rows[j];
      let rad: number, z: number;
      const w = r.rho * r.rho * r.rho;
      const rFace = r.rho * (rs[i] + (rf - rs[i]) * w);
      if (r.kind === "front") { rad = rFace; z = T / 2 + p.dome * bulge(r.rho); }
      else if (r.kind === "back") { rad = rFace; z = -(T / 2 + p.backDome * bulge(r.rho)); }
      else if (Number.isNaN(r.a)) { rad = rf + E; z = hz * r.rho; }
      else { rad = rf + E * Math.cos(r.a); z = (r.a >= 0 ? hz : -hz) + E * Math.sin(r.a); }
      const k = (i * NV + j) * 3;
      base[k] = rad * c;
      base[k + 1] = rad * sn;
      base[k + 2] = z;
    }
  }
  let index = plateIndex(NU, NV);
  // the winding is fixed by construction, but check once per size that it faces outwards
  {
    let vol = 0;
    for (let t = 0; t < index.length; t += 3) {
      const A = index[t] * 3, B = index[t + 1] * 3, C = index[t + 2] * 3;
      vol += base[A] * (base[B + 1] * base[C + 2] - base[B + 2] * base[C + 1]) - base[A + 1] * (base[B] * base[C + 2] - base[B + 2] * base[C]) + base[A + 2] * (base[B] * base[C + 1] - base[B + 1] * base[C]);
    }
    if (vol < 0) {
      index = index.slice();
      for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
    }
  }
  const baseN = new Float32Array(n * 3);
  plateNormals(NU, NV, base, index, baseN);
  // filters leave the back alone when "keep the back smooth" is on (protectInner)
  const mask = new Float32Array(n);
  for (let k = 0; k < n; k++) mask[k] = s.protectInner ? 1 - smoothstep(0.3, 0.75, -baseN[k * 3 + 2]) : 1;
  const pos = base.slice();
  const curN = baseN.slice();
  let dirty = false;
  const ctx: RingCtx = {
    NU, NV, R: 0, theta, phi, thick, wid, prof: new Float32Array(NV * 2), base, baseN, mask, pos, time, shape: s,
    plate: { W, H, T, faceRows: Nf },
    normals() {
      if (dirty) {
        plateNormals(NU, NV, pos, index, curN);
        dirty = false;
      }
      return curN;
    },
    touch() {
      dirty = true;
    },
  };
  for (const f of design.filters) {
    if (!f.enabled) continue;
    const def = FILTERS[f.type];
    if (!def || !def.plate) continue;
    const params = { ...defaultsOf(f.type), ...f.params };
    def.apply(ctx, params, regionWeights(ctx, params));
  }
  // keep the shared centre vertices welded: every column's copy follows column 0
  for (let i = 1; i < NU; i++)
    for (const j of [0, NV - 1]) {
      const k = (i * NV + j) * 3, k0 = j * 3;
      pos[k] = pos[k0]; pos[k + 1] = pos[k0 + 1]; pos[k + 2] = pos[k0 + 2];
    }
  dirty = true;
  const normals = ctx.normals().slice();

  // fittings: a loop or bail for a chain, a post for a stud, a hook for a drop
  const extras: RingBuild["extras"] = [];
  const wr = Math.max(0.3, p.wire) / 2;
  const fx = p.fitX ?? 0, fy = p.fitY ?? 0;
  const top = topAt(p.outline, W, H, fx) + fy;
  if (p.fitting === "loop" || p.fitting === "bail") {
    const rc = p.loopSize / 2 + wr;
    const tall = p.fitting === "bail" ? 1.7 : 1;
    const cy = top + rc * tall - wr * 1.2; // dips into the plate so it is joined
    extras.push(loopTube((t) => {
      const a = t * Math.PI * 2;
      return new THREE.Vector3(fx, cy + Math.sin(a) * rc * tall, Math.cos(a) * rc * (p.fitting === "bail" ? 0.8 : 1));
    }, wr, 72, 16));
  } else if (p.fitting === "post") {
    const back = T / 2 + p.backDome;
    extras.push(tube((t) => new THREE.Vector3(fx, fy, -back * 0.3 - t * (back * 0.7 + 10.5)), wr, 24, 16));
  } else if (p.fitting === "hook") {
    // a French hook: up from the top, over the ear, and down behind
    const Rh = Math.max(3.5, p.loopSize * 1.2);
    const y1 = top + 2.5;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, top - 0.8, 0),
      new THREE.Vector3(0, top + 1.2, 0),
      new THREE.Vector3(0, y1, 0),
      ...Array.from({ length: 9 }, (_, k) => {
        const a = (Math.PI * (k + 1)) / 10;
        return new THREE.Vector3(0, y1 + Math.sin(a) * Rh, -Rh + Math.cos(a) * Rh);
      }),
      new THREE.Vector3(0, y1 - 0.5, -2 * Rh),
      new THREE.Vector3(0, y1 - 8, -2 * Rh - 0.6),
      new THREE.Vector3(0, y1 - 13, -2 * Rh - 1.8),
    ]);
    extras.push(tube((t) => curve.getPoint(t).setX(fx), wr, 120, 14));
  }
  // openwork: a pierced frame and motif the size of the outline takes the place of the solid body
  let bodyless: number | undefined;
  if (s.openwork?.enabled) {
    const ow = { ...openworkOf(s), size: W, across: H, lift: 0, flat: true };
    extras.unshift(openworkMesh(ow, null, res === "export" || res === "high"));
    bodyless = Math.min(ow.wire, ow.thickness);
  }
  const out: RingBuild = {
    NU, NV, open: false, theta0: 0, span: Math.PI * 2, taper: new Float32Array(NU).fill(1), extras,
    positions: pos, normals, index, inlayMeshes: [], ctx, plate: true, bodyless,
  };
  // hollow back: not for an openwork body, which is all wire already
  const hollow = bodyless === undefined ? hollowOf(s) : null;
  const post = hollow && p.fitting === "post" ? { x: fx, y: fy, r: wr + 0.5 } : null;
  if (hollow && hollowPlate(out, design, hollow, (u, v) => sampleSurface(out, u, v), Nf, post)) {
    plateNormals(NU, NV, pos, index, normals);
    out.hollowWall = hollow.wall;
  }
  return out;
}

/** Thinnest wall of a plate: front-to-back at every point of the faces, and the edge thickness. */
export function plateMinWall(b: RingBuild) {
  const { NU, NV, positions: p } = b;
  let min = b.ctx.plate?.T ?? Infinity;
  for (let i = 0; i < NU; i += 2)
    for (let j = 1; j < (b.ctx.plate?.faceRows ?? 0); j++) {
      const f = (i * NV + j) * 3 + 2, k = (i * NV + (NV - 1 - j)) * 3 + 2;
      min = Math.min(min, p[f] - p[k]);
    }
  return min;
}
