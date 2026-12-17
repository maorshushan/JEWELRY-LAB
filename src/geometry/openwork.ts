// Openwork (pierced) centrepieces: a frame drawn as a wire and a motif inside it, as a 2D signed
// distance field. Marching squares turns the field into outlines with holes, which are extruded with
// a small bevel, refined, and bent over the top of the band so they follow its curve.

import * as THREE from "three";
import { TessellateModifier } from "three/examples/jsm/modifiers/TessellateModifier.js";
import { sampleSDF, stampSDF } from "./stampMask";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { OpenworkParams, ShapeParams } from "../types";

export const DEFAULT_OPENWORK: OpenworkParams = {
  enabled: false, frame: "ogee", motif: "fleur", size: 11, across: 11, wire: 0.7, thickness: 1.3, cutBand: true, lift: 0,
};
export const openworkOf = (s: ShapeParams): OpenworkParams => ({ ...DEFAULT_OPENWORK, ...(s.openwork ?? {}) });

// ---- 2D distance functions (normalised: the frame fits in [-1, 1]²) -------------------------------

const len = (x: number, y: number) => Math.hypot(x, y);
const circle = (x: number, y: number, cx: number, cy: number, r: number) => len(x - cx, y - cy) - r;
function box(x: number, y: number, hx: number, hy: number) {
  const dx = Math.abs(x) - hx, dy = Math.abs(y) - hy;
  return len(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
}
/** A pointed leaf (vesica) starting at (cx, cy) and pointing along angle a: length 2h, half-width w. */
function leaf(x: number, y: number, cx: number, cy: number, a: number, h: number, w: number) {
  const c = Math.cos(a), s = Math.sin(a);
  const dx = x - cx, dy = y - cy;
  const px = Math.abs(-dx * s + dy * c), py = Math.abs(dx * c + dy * s - h);
  const r = (h * h + w * w) / (2 * w), d = r - w;
  // iq's sdVesica
  return (py - h) * d > px * h ? len(px, py - h) : len(px + d, py) - r;
}
function hexagon(x: number, y: number, r: number) {
  const kx = -0.866025404, ky = 0.5, kz = 0.577350269;
  let px = Math.abs(x), py = Math.abs(y);
  const d = 2 * Math.min(kx * px + ky * py, 0);
  px -= d * kx;
  py -= d * ky;
  px -= Math.min(Math.max(px, -kz * r), kz * r);
  py -= r;
  return len(px, py) * Math.sign(py);
}
function star(x: number, y: number, r: number, n: number, m: number) {
  // iq's sdStar (n points, m = 2 .. n)
  const an = Math.PI / n, en = Math.PI / m;
  const acsx = Math.cos(an), acsy = Math.sin(an), ecsx = Math.cos(en), ecsy = Math.sin(en);
  const ang = Math.atan2(x, y);
  const bn = ((ang % (2 * an)) + 2 * an) % (2 * an) - an;
  const l = len(x, y);
  let px = l * Math.cos(bn), py = l * Math.abs(Math.sin(bn));
  px -= r * acsx;
  py -= r * acsy;
  const h = Math.min(Math.max(-(px * ecsx + py * ecsy) / 1, 0), (r * acsy) / ecsy);
  px += ecsx * h;
  py += ecsy * h;
  return len(px, py) * Math.sign(px);
}
function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function heart(x: number, y: number) {
  // two lobes and a point, blended so the dip between the lobes is soft enough to trace a wire around
  const l = smin(circle(x, y, -0.45, 0.33, 0.52), circle(x, y, 0.45, 0.33, 0.52), 0.35);
  const c = Math.SQRT1_2, dx = x, dy = y + 0.25;
  const diamond = box(c * (dx + dy), c * (dy - dx), 0.56, 0.56);
  return smin(l, diamond, 0.2);
}

function frameSDF(f: OpenworkParams["frame"], x: number, y: number) {
  switch (f) {
    case "circle": return len(x, y) - 1;
    case "quatrefoil": return Math.min(circle(x, y, 0.5, 0, 0.5), circle(x, y, -0.5, 0, 0.5), circle(x, y, 0, 0.5, 0.5), circle(x, y, 0, -0.5, 0.5));
    case "ogee": // Talavera tile: four round lobes with pointed corners between them
      return Math.min(circle(x, y, 0.5, 0, 0.48), circle(x, y, -0.5, 0, 0.48), circle(x, y, 0, 0.5, 0.48), circle(x, y, 0, -0.5, 0.48), box(x, y, 0.66, 0.66) + 0.0);
    case "diamond": return (Math.abs(x) + Math.abs(y) - 1) / Math.SQRT2;
    case "hexagon": return hexagon(y, x, 0.9);
    case "heart": return heart(x, -y);
    default: return Infinity;
  }
}

function motifSDF(m: OpenworkParams["motif"], x: number, y: number, reach: number) {
  switch (m) {
    case "fleur": {
      // four leaves out to the frame, four small ones between them, and a round heart
      let d = circle(x, y, 0, 0, 0.13);
      for (let k = 0; k < 4; k++) d = Math.min(d, leaf(x, y, 0, 0, (k * Math.PI) / 2, reach * 0.5, 0.115));
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 4 + (k * Math.PI) / 2;
        d = Math.min(d, leaf(x, y, 0, 0, a, 0.34, 0.075));
      }
      return d;
    }
    case "flower": {
      let d = circle(x, y, 0, 0, 0.2);
      for (let k = 0; k < 6; k++) d = Math.min(d, leaf(x, y, 0, 0, (k * Math.PI) / 3, reach * 0.5, 0.22));
      return d;
    }
    case "petals": {
      let d = circle(x, y, 0, 0, 0.18);
      for (let k = 0; k < 4; k++) d = Math.min(d, leaf(x, y, 0, 0, Math.PI / 4 + (k * Math.PI) / 2, reach * 0.5, 0.26));
      return d;
    }
    case "star": return star(x, y, reach * 0.98, 5, 2.6);
    case "cross": return Math.min(box(x, y, reach, 0.12), box(x, y, 0.12, reach), circle(x, y, 0, 0, 0.22));
    default: return Infinity;
  }
}

/**
 * An uploaded or chosen element (SVG, image, symbol or text) as solid metal, repeated round the
 * middle. Returns a signed distance in frame units (negative inside), or null when it has none.
 */
function customMotif(o: OpenworkParams, flat: boolean, k: number) {
  const src = o.glyph === "text" ? String(o.text || "").trim() : o.glyph === "custom" ? String(o.mask || "") : String(o.glyph || "❀");
  const sdf = src ? stampSDF(src, true) : null;
  if (!sdf) return null;
  const N = Math.max(1, Math.round(o.symmetry ?? 1)), step = (Math.PI * 2) / N;
  const sz = Math.max(0.05, o.elemSize ?? 0.6), off = o.elemOffset ?? 0;
  // thin lines (a drawing, an outline image, fine letters) grow to at least the wire's width, or
  // they would be thinner than the mesh can hold and vanish
  let thickest = 0;
  for (let i = 0; i < sdf.data.length; i++) if (sdf.data[i] > thickest) thickest = sdf.data[i];
  const grow = Math.max(0, o.wire / 2 / k - thickest * sz);
  // a kaleidoscope sets each copy off to one side of its slice, standing parallel to the middle of
  // the slice, and adds its mirror image on the other side: pairs side by side, as in a fleur
  const side = o.kaleido ? Math.min(step / 4, Math.PI / 6) : 0;
  const t = ((o.elemTurn ?? 0) * Math.PI) / 180 + side, ct = Math.cos(t), st = Math.sin(t);
  // one copy, pointing up from the middle (angle measured from straight up)
  const one = (x: number, y: number) => {
    y -= off;
    const lx = (x * ct + y * st) / sz, ly = (-x * st + y * ct) / sz;
    // far from the element: a lower bound on the distance is enough, and much cheaper
    const far = Math.max(Math.abs(lx), Math.abs(ly)) - 0.5;
    if (far > 0.25) return far * sz - grow;
    return -sampleSDF(sdf, lx + 0.5, 0.5 - ly) * sz - grow;
  };
  const rot: [number, number, boolean][] = [];
  for (let i = 0; i < N; i++) {
    rot.push([Math.cos(i * step + side), Math.sin(i * step + side), false]);
    if (o.kaleido) rot.push([Math.cos(i * step - side), Math.sin(i * step - side), true]);
  }
  return (u: number, v0: number) => {
    // a pendant is seen with +y up; on a band the element's top points along +across
    const v = flat ? -v0 : v0;
    // the union of every copy turned round the middle (and its mirror image), so copies that are
    // bigger than their slice overlap smoothly instead of being cut along straight lines
    let d = Infinity;
    for (const [c, sn, mirrored] of rot) {
      const x = u * c - v * sn, y = u * sn + v * c;
      d = Math.min(d, one(mirrored ? -x : x, y));
    }
    return d;
  };
}

/** Signed distance in mm: negative inside the metal. */
export function openworkField(o: OpenworkParams & { flat?: boolean }) {
  const sx = o.size / 2, sy = o.across / 2, k = Math.min(sx, sy);
  const w = o.wire / 2;
  // how far the motif reaches: to the frame's inner edge, or right out when there's no frame
  const reach = o.frame === "none" ? 1 : 1 - w / k * 0.2;
  const custom = o.motif === "custom" ? customMotif(o, !!o.flat, k) : null;
  return (x: number, y: number) => {
    const u = x / sx, v = y / sy;
    const f = frameSDF(o.frame, u, v);
    const frame = Number.isFinite(f) ? Math.abs(f * k) - w : Infinity;
    if (custom) {
      // your design stays inside the frame, like the built-in motifs
      const m = custom(x / k, y / k) * k;
      return Math.min(frame, Number.isFinite(f) ? Math.max(m, f * k - w * 0.5) : m);
    }
    const m = motifSDF(o.motif, u, v, reach) * k;
    // motif lines thicken a little so thin leaves stay printable
    return Math.min(frame, m - Math.max(0, 0.6 * w - 0.25));
  };
}

// ---- marching squares ---------------------------------------------------------------------------

type Loop = THREE.Vector2[];

export function contours(F: (x: number, y: number) => number, x0: number, y0: number, x1: number, y1: number, h: number): Loop[] {
  const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1;
  const val = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[j * nx + i] = F(x0 + i * h, y0 + j * h);
  const at = (i: number, j: number) => val[j * nx + i];
  // edge ids: horizontal (i,j)-(i+1,j) = 2*(j*nx+i), vertical (i,j)-(i,j+1) = 2*(j*nx+i)+1
  const pts = new Map<number, THREE.Vector2>();
  const point = (id: number) => {
    let p = pts.get(id);
    if (p) return p;
    const base = id >> 1, i = base % nx, j = Math.floor(base / nx);
    const a = at(i, j), b = id & 1 ? at(i, j + 1) : at(i + 1, j);
    const t = a / (a - b);
    p = id & 1 ? new THREE.Vector2(x0 + i * h, y0 + (j + t) * h) : new THREE.Vector2(x0 + (i + t) * h, y0 + j * h);
    pts.set(id, p);
    return p;
  };
  const next = new Map<number, number>();
  const seg = (a: number, b: number) => {
    // keep the metal (negative) on the left of a → b
    const pa = point(a), pb = point(b);
    const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
    const nxl = -(pb.y - pa.y), nyl = pb.x - pa.x;
    const l = Math.hypot(nxl, nyl) || 1;
    const e = h * 0.25;
    if (F(mx + (nxl / l) * e, my + (nyl / l) * e) < F(mx - (nxl / l) * e, my - (nyl / l) * e)) next.set(a, b);
    else next.set(b, a);
  };
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const bl = at(i, j), br = at(i + 1, j), tr = at(i + 1, j + 1), tl = at(i, j + 1);
      const c = (bl < 0 ? 1 : 0) | (br < 0 ? 2 : 0) | (tr < 0 ? 4 : 0) | (tl < 0 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const B = 2 * (j * nx + i), T = 2 * ((j + 1) * nx + i), L = 2 * (j * nx + i) + 1, Rr = 2 * (j * nx + i + 1) + 1;
      switch (c) {
        case 1: case 14: seg(L, B); break;
        case 2: case 13: seg(B, Rr); break;
        case 3: case 12: seg(L, Rr); break;
        case 4: case 11: seg(Rr, T); break;
        case 6: case 9: seg(B, T); break;
        case 7: case 8: seg(L, T); break;
        case 5: case 10: {
          const centre = (bl + br + tr + tl) / 4;
          if ((c === 5) === centre < 0) { seg(L, T); seg(B, Rr); }
          else { seg(L, B); seg(Rr, T); }
          break;
        }
      }
    }
  const loops: Loop[] = [];
  const seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop: Loop = [];
    let cur: number | undefined = start;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      loop.push(point(cur));
      cur = next.get(cur);
    }
    if (loop.length >= 4) loops.push(simplify(loop, h * 0.12));
  }
  return loops;
}

/** Drop points that barely change the outline (closed loop). */
function simplify(loop: Loop, tol: number): Loop {
  const out: Loop = [];
  for (let k = 0; k < loop.length; k++) {
    const a = out.length ? out[out.length - 1] : loop[loop.length - 1];
    const b = loop[k], c = loop[(k + 1) % loop.length];
    const ab = b.clone().sub(a), ac = c.clone().sub(a);
    const l = ac.length();
    const dev = l > 1e-9 ? Math.abs(ab.x * ac.y - ab.y * ac.x) / l : ab.length();
    if (dev > tol) out.push(b);
  }
  return out.length >= 3 ? out : loop;
}

const area = (l: Loop) => {
  let a = 0;
  for (let k = 0; k < l.length; k++) {
    const p = l[k], q = l[(k + 1) % l.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
};
function inside(p: THREE.Vector2, l: Loop) {
  let c = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const a = l[i], b = l[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** Outlines with their holes, as three.js shapes. */
export function shapesOf(loops: Loop[], minArea = 0) {
  // slivers (traced where a folded or noisy field just grazes zero) would break the triangulation
  loops = loops.filter((l) => Math.abs(area(l)) > minArea);
  // nest by containment rather than trusting each loop's direction: even depth is metal, odd a hole
  const info = loops.map((l) => ({ l, a: Math.abs(area(l)), depth: 0, parent: -1 }));
  info.forEach((x, i) => {
    let best = -1;
    info.forEach((y, k) => {
      if (k === i || y.a <= x.a || !inside(x.l[0], y.l)) return;
      x.depth++;
      if (best < 0 || y.a < info[best].a) best = k;
    });
    x.parent = best;
  });
  const shapes = new Map<number, THREE.Shape>();
  info.forEach((x, i) => {
    if (x.depth % 2) return;
    shapes.set(i, new THREE.Shape(area(x.l) > 0 ? x.l : [...x.l].reverse()));
  });
  info.forEach((x) => {
    if (!(x.depth % 2) || x.parent < 0) return;
    const host = shapes.get(x.parent);
    if (host) host.holes.push(new THREE.Path(area(x.l) < 0 ? [...x.l] : [...x.l].reverse()));
  });
  return [...shapes.values()];
}

// ---- the solid ----------------------------------------------------------------------------------

const cache = new Map<string, { positions: Float32Array; index: Uint32Array; pieces: number }>();

/**
 * Flat openwork solid in mm: x along the band, y across it, z through it (centred on 0).
 * Cached by its parameters; bending onto the band is done per build.
 */
function flatOpenwork(o: OpenworkParams & { flat?: boolean }, fine: boolean) {
  const key = JSON.stringify([o, fine]);
  const hit = cache.get(key);
  if (hit) return hit;
  const out = buildFlat(o, fine, Math.max(0.3, o.thickness));
  if (cache.size > 12) cache.clear();
  cache.set(key, out);
  return out;
}

/**
 * Trace the outline once, then extrude each separate piece on its own: a bevel can make one
 * piece's cap triangulation fail where its strokes nearly touch, so that piece backs off to a
 * smaller bevel (or a simpler outline) while the rest keep theirs.
 */
function buildFlat(o: OpenworkParams & { flat?: boolean }, fine: boolean, t: number) {
  const bs = Math.min(0.2, o.wire * 0.28, t * 0.25), bt = Math.min(0.24, t * 0.3);
  const F = openworkField(o);
  const h = Math.min(fine ? 0.04 : 0.07, o.wire / 5);
  const ex = o.size / 2 + o.wire + h * 2, ey = o.across / 2 + o.wire + h * 2;
  // the bevel grows the outline by bs: trace it that much smaller
  const loops = contours((x, y) => F(x, y) + bs, -ex, -ey, ex, ey, h);
  const shapes = shapesOf(loops, h * h * 3);
  const parts: { positions: Float32Array; index: Uint32Array }[] = [];
  for (const shape of shapes) {
    let done: { positions: Float32Array; index: Uint32Array } | null = null;
    for (const [bevel, tol] of [[1, 0], [0.55, 0], [0.25, 0], [0, 0], [0.5, h * 0.4], [0, h * 0.6]]) {
      const sh = tol ? coarser(shape, tol) : shape;
      const g = extrudePiece(sh, t, bs * bevel, bt * bevel, fine);
      if (isClosed(g.index)) { done = g; break; }
    }
    if (done) parts.push(done);
  }
  // join the pieces into one indexed mesh
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.positions.length; ni += p.index.length; }
  const positions = new Float32Array(nv), index = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const p of parts) {
    positions.set(p.positions, ov);
    for (let k = 0; k < p.index.length; k++) index[oi + k] = p.index[k] + ov / 3;
    ov += p.positions.length;
    oi += p.index.length;
  }
  return { positions, index, pieces: parts.length };
}

function coarser(shape: THREE.Shape, tol: number) {
  const out = new THREE.Shape(simplify(shape.getPoints(), tol));
  out.holes = shape.holes.map((hl) => new THREE.Path(simplify(hl.getPoints(), tol)));
  return out;
}

function extrudePiece(shape: THREE.Shape, t: number, bs: number, bt: number, fine: boolean) {
  const depth = Math.max(0.05, t - 2 * bt);
  let geom: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bs > 0, bevelThickness: bt, bevelSize: bs, bevelSegments: 3, curveSegments: 1, steps: 1,
  });
  geom.translate(0, 0, -depth / 2);
  geom.deleteAttribute("uv");
  geom.deleteAttribute("normal");
  // long cap triangles would cut straight across the curve of the band: split them
  geom = new TessellateModifier(fine ? 0.35 : 0.6, 10).modify(geom);
  geom.deleteAttribute("uv");
  geom.deleteAttribute("normal");
  geom = mergeVertices(geom, 1e-4);
  const out = { positions: new Float32Array(geom.attributes.position.array), index: new Uint32Array(geom.index!.array) };
  geom.dispose();
  return out;
}

/** How many separate pieces the openwork falls into (0 when it is empty), for warnings. */
export function openworkPieces(o: OpenworkParams & { flat?: boolean }) {
  return flatOpenwork(o, false).pieces;
}

/** Every directed edge has exactly one opposite: the solid is closed. */
function isClosed(index: Uint32Array) {
  const edges = new Map<number, number>();
  const N = 4294967296;
  for (let t = 0; t < index.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const k = index[t + e] * N + index[t + ((e + 1) % 3)];
      edges.set(k, (edges.get(k) ?? 0) + 1);
    }
  for (const [k, n] of edges) {
    const a = Math.floor(k / N), b = k - a * N;
    if (n !== 1 || edges.get(b * N + a) !== 1) return false;
  }
  return true;
}

/** The centrepiece bent over (or, with R0 null, left flat as a whole pendant) over the top of a band whose centre line at the top has radius R0. */
export function openworkMesh(o: OpenworkParams & { flat?: boolean }, R0: number | null, fine: boolean) {
  const flat = flatOpenwork(o, fine);
  const n = flat.positions.length / 3;
  let pos = new Float32Array(n * 3);
  const Rm = (R0 ?? 0) + o.lift;
  if (R0 === null) {
    // flat: a pendant or earring, facing +z with its top at +y (the band's 'across' runs the other way)
    pos = flat.positions.slice();
    for (let k = 1; k < pos.length; k += 3) pos[k] = -pos[k];
  }
  else for (let k = 0; k < n; k++) {
    const x = flat.positions[k * 3], y = flat.positions[k * 3 + 1], z = flat.positions[k * 3 + 2];
    const phi = x / Rm, r = Rm + z;
    pos[k * 3] = r * Math.sin(phi);
    pos[k * 3 + 1] = r * Math.cos(phi);
    pos[k * 3 + 2] = y;
  }
  let index = flat.index;
  // bending swaps handedness: make sure the triangles face out
  let vol = 0;
  for (let t = 0; t < index.length; t += 3) {
    const A = index[t] * 3, B = index[t + 1] * 3, C = index[t + 2] * 3;
    vol += pos[A] * (pos[B + 1] * pos[C + 2] - pos[B + 2] * pos[C + 1]) - pos[A + 1] * (pos[B] * pos[C + 2] - pos[B + 2] * pos[C]) + pos[A + 2] * (pos[B] * pos[C + 1] - pos[B + 1] * pos[C]);
  }
  if (vol < 0) {
    index = index.slice();
    for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2], index[t + 1]];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  const normals = new Float32Array(g.attributes.normal.array);
  g.dispose();
  return { positions: pos, normals, index };
}
