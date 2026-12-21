import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import type { CutId } from "../types";
import { meshVolume } from "../geometry/ring";

// Stones are built at girdle width 1 (local X), table up (+Y), girdle top at y = 0.
// Elongated shapes extend along local Z.

export interface CutGeom {
  id: CutId;
  geometry: THREE.BufferGeometry;
  planes: THREE.Vector4[]; // facet planes (n, d), dot(n,p) <= d inside
  crown: number; // top of stone (y)
  bottom: number; // lowest point (y, negative)
  outline: THREE.Vector2[]; // girdle outline in (x, z), counter-clockwise
  length: number; // extent along z (width is 1)
  volume: number; // at width 1
  faceted: boolean;
}

export const CUTS: { id: CutId; name: string }[] = [
  { id: "round", name: "Round brilliant" },
  { id: "oval", name: "Oval" },
  { id: "cushion", name: "Cushion" },
  { id: "princess", name: "Princess" },
  { id: "emerald", name: "Emerald (step)" },
  { id: "asscher", name: "Asscher" },
  { id: "pear", name: "Pear" },
  { id: "marquise", name: "Marquise" },
  { id: "trillion", name: "Trillion" },
  { id: "baguette", name: "Baguette" },
  { id: "cabochon", name: "Cabochon" },
  { id: "pearl", name: "Pearl / sphere" },
];

type Outline = (t: number) => [number, number];

const superellipse = (n: number, ax = 0.5, az = 0.5): Outline => (t) => {
  const c = Math.cos(t), s = Math.sin(t);
  return [ax * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), az * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
};

const OUTLINES: Partial<Record<CutId, Outline>> = {
  round: (t) => [0.5 * Math.cos(t), 0.5 * Math.sin(t)],
  oval: (t) => [0.5 * Math.cos(t), 0.7 * Math.sin(t)],
  cushion: superellipse(3.2, 0.5, 0.55),
  princess: superellipse(14),
  // a pear: a round end (half a circle) and full, convex shoulders that taper to a point,
  // 1.6 times as long as it is wide, centred on its length
  pear: (t) => {
    const s = Math.sin(t), c = Math.cos(t);
    const R = 0.5, L = 1.6, zc = R - L / 2;
    if (s <= 0) return [R * c, zc + R * s];
    const u = 1 - Math.abs(1 - (2 * Math.atan2(s, c)) / Math.PI); // 0 at the widest, 1 at the tip
    const half = R * (Math.cos((Math.PI * u) / 2) + 0.18 * u * Math.sin(Math.PI * u));
    return [c < 0 ? -half : half, zc + (L - R) * u];
  },
  marquise: (t) => {
    const c = Math.cos(t), s = Math.sin(t);
    return [0.5 * Math.sign(c) * Math.pow(Math.abs(c), 1.35), 0.95 * s];
  },
  trillion: (t) => {
    const k = (2 * Math.PI) / 3;
    const a = t + Math.PI / 2;
    const m = ((a % k) + k) % k - k / 2;
    const r = (0.5 * Math.cos(k / 2)) / Math.cos(m);
    const rr = r * 0.82 + 0.5 * 0.18 * 0.62;
    return [rr * Math.cos(t) * 1.06, rr * Math.sin(t) * 1.06 - 0.05];
  },
};

const STEP: Partial<Record<CutId, { length: number; corner: number }>> = {
  emerald: { length: 1.4, corner: 0.16 },
  asscher: { length: 1.0, corner: 0.24 },
  baguette: { length: 2.4, corner: 0.02 },
};

function octagon(w: number, l: number, corner: number): [number, number][] {
  const x = w / 2, z = l / 2, c = corner;
  return [
    [x, -z + c], [x, z - c], [x - c, z], [-x + c, z], [-x, z - c], [-x, -z + c], [-x + c, -z], [x - c, -z],
  ];
}

function brilliantPoints(o: Outline) {
  const pts: THREE.Vector3[] = [];
  const crownH = 0.16, girdle = 0.03, pavH = 0.43, table = 0.56;
  const G = 48;
  for (let i = 0; i < G; i++) {
    const t = (i / G) * Math.PI * 2;
    const [x, z] = o(t);
    pts.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, -girdle, z));
  }
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI * 2;
    const [x, z] = o(t);
    pts.push(new THREE.Vector3(x * 0.8, crownH * 0.58, z * 0.8)); // bezel tips
    const [tx, tz] = o(t + Math.PI / 8);
    pts.push(new THREE.Vector3(tx * table, crownH, tz * table)); // table corners
    pts.push(new THREE.Vector3(tx * 0.53, -girdle - pavH * 0.48, tz * 0.53)); // pavilion mains
    const [ux, uz] = o(t);
    pts.push(new THREE.Vector3(ux * 0.18, -girdle - pavH * 0.86, uz * 0.18));
  }
  pts.push(new THREE.Vector3(0, -girdle - pavH, 0));
  return pts;
}

function stepPoints(outline: [number, number][]) {
  const pts: THREE.Vector3[] = [];
  const girdle = 0.03;
  const crown: [number, number][] = [[1, 0], [0.9, 0.05], [0.8, 0.095], [0.66, 0.12]];
  const pav: [number, number][] = [[0.82, -0.14], [0.62, -0.27], [0.4, -0.37], [0.16, -0.45]];
  for (const [x, z] of outline) {
    for (const [s, y] of crown) pts.push(new THREE.Vector3(x * s, y, z * s));
    pts.push(new THREE.Vector3(x, -girdle, z));
    for (const [s, y] of pav) {
      // keel: shrink more across than along
      pts.push(new THREE.Vector3(x * s, y - girdle, z * (s + (1 - s) * 0.35)));
    }
  }
  return pts;
}

function planesOf(geom: THREE.BufferGeometry) {
  const p = geom.attributes.position;
  const planes: THREE.Vector4[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b)).normalize();
    if (!isFinite(n.x)) continue;
    const d = n.dot(a);
    if (!planes.some((q) => Math.abs(q.x * n.x + q.y * n.y + q.z * n.z - 1) < 1e-4 && Math.abs(q.w - d) < 1e-4))
      planes.push(new THREE.Vector4(n.x, n.y, n.z, d));
  }
  return planes;
}

const cache = new Map<CutId, CutGeom>();

export function getCut(id: CutId): CutGeom {
  const hit = cache.get(id);
  if (hit) return hit;
  let g: CutGeom;
  if (id === "cabochon" || id === "pearl") {
    const geometry =
      id === "pearl"
        ? new THREE.SphereGeometry(0.5, 48, 32).translate(0, 0.0, 0)
        : new THREE.SphereGeometry(0.5, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1.3);
    const outline: THREE.Vector2[] = [];
    for (let i = 0; i < 48; i++) {
      const t = (i / 48) * Math.PI * 2;
      outline.push(new THREE.Vector2(0.5 * Math.cos(t), (id === "pearl" ? 0.5 : 0.65) * Math.sin(t)));
    }
    g = {
      id, geometry, planes: [], outline, faceted: false,
      crown: id === "pearl" ? 0.5 : 0.4,
      bottom: id === "pearl" ? -0.5 : 0,
      length: id === "pearl" ? 1 : 1.3,
      volume: id === "pearl" ? (Math.PI / 6) : (2 / 3) * Math.PI * 0.5 * 0.65 * 0.4,
    };
  } else {
    const step = STEP[id];
    let pts: THREE.Vector3[];
    let outlinePts: [number, number][];
    if (step) {
      outlinePts = octagon(1, step.length, step.corner);
      pts = stepPoints(outlinePts);
    } else {
      const o = OUTLINES[id] ?? OUTLINES.round!;
      pts = brilliantPoints(o);
      outlinePts = Array.from({ length: 48 }, (_, i) => o((i / 48) * Math.PI * 2));
    }
    const geometry = new ConvexGeometry(pts);
    geometry.computeBoundingBox();
    const bb = geometry.boundingBox!;
    const planes = planesOf(geometry);
    const pos = geometry.attributes.position.array;
    g = {
      id, geometry, planes, faceted: true,
      crown: bb.max.y, bottom: bb.min.y,
      outline: outlinePts.map(([x, z]) => new THREE.Vector2(x, z)),
      length: bb.max.z - bb.min.z,
      volume: Math.abs(meshVolume(pos, null)),
    };
  }
  cache.set(id, g);
  return g;
}

export function caratWeight(cut: CutId, widthMm: number, density: number) {
  const g = getCut(cut);
  const mm3 = g.volume * widthMm ** 3;
  return ((mm3 / 1000) * density) / 0.2;
}
