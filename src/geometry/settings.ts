import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Stone } from "../types";
import { getCut, type CutGeom } from "../gems/cuts";

// All setting parts are closed (watertight) shells in the stone's local frame:
// origin on the band surface, +Y along the surface normal, units mm.

/** A closed tube along a polyline, with flat caps (or closed loop). */
export function closedTube(path: THREE.Vector3[], radius: (t: number) => number, radial = 12, loop = false) {
  const n = path.length;
  const positions: number[] = [];
  const index: number[] = [];
  const tangent = new THREE.Vector3(), normal = new THREE.Vector3(), binormal = new THREE.Vector3();
  let prevNormal = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = path[loop ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = path[loop ? (i + 1) % n : Math.min(n - 1, i + 1)];
    tangent.subVectors(b, a).normalize();
    if (i === 0) {
      const helper = Math.abs(tangent.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      normal.crossVectors(tangent, helper).normalize();
    } else {
      normal.copy(prevNormal).addScaledVector(tangent, -prevNormal.dot(tangent)).normalize();
    }
    prevNormal = normal.clone();
    binormal.crossVectors(tangent, normal);
    const r = radius(i / (n - 1));
    for (let k = 0; k < radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const c = Math.cos(ang) * r, s = Math.sin(ang) * r;
      positions.push(path[i].x + normal.x * c + binormal.x * s, path[i].y + normal.y * c + binormal.y * s, path[i].z + normal.z * c + binormal.z * s);
    }
  }
  const segs = loop ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const i1 = (i + 1) % n;
    for (let k = 0; k < radial; k++) {
      const k1 = (k + 1) % radial;
      const a = i * radial + k, b = i1 * radial + k, c = i1 * radial + k1, d = i * radial + k1;
      index.push(a, d, c, a, c, b);
    }
  }
  if (!loop) {
    const c0 = positions.length / 3;
    positions.push(path[0].x, path[0].y, path[0].z);
    const c1 = c0 + 1;
    positions.push(path[n - 1].x, path[n - 1].y, path[n - 1].z);
    for (let k = 0; k < radial; k++) {
      const k1 = (k + 1) % radial;
      index.push(c0, k1, k);
      index.push(c1, (n - 1) * radial + k, (n - 1) * radial + k1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  fixWinding(g);
  g.computeVertexNormals();
  return g;
}

/** Make sure a closed shell has outward-facing triangles (positive volume). */
function fixWinding(g: THREE.BufferGeometry) {
  const p = g.attributes.position.array as Float32Array;
  const idx = g.index!.array as Uint32Array | Uint16Array;
  let v = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  if (v < 0) {
    for (let t = 0; t < idx.length; t += 3) {
      const tmp = idx[t + 1];
      idx[t + 1] = idx[t + 2];
      idx[t + 2] = tmp;
    }
  }
}

/** Closed wall that follows a 2D outline (x, z): used for bezels and flush rims. */
export function outlineWall(outline: THREE.Vector2[], inner: number, thickness: number, y0: number, y1: number, lip = 0) {
  const n = outline.length;
  // outward normals of the outline (2D)
  const loops: THREE.Vector3[][] = [[], [], [], []];
  for (let i = 0; i < n; i++) {
    const a = outline[(i - 1 + n) % n], b = outline[(i + 1) % n];
    const t = new THREE.Vector2().subVectors(b, a).normalize();
    let nx = t.y, nz = -t.x;
    const p = outline[i];
    if (nx * p.x + nz * p.y < 0) { nx = -nx; nz = -nz; }
    const ix = p.x * inner, iz = p.y * inner;
    loops[0].push(new THREE.Vector3(ix, y0, iz));
    loops[1].push(new THREE.Vector3(ix - nx * lip, y1, iz - nz * lip));
    loops[2].push(new THREE.Vector3(ix + nx * thickness, y1, iz + nz * thickness));
    loops[3].push(new THREE.Vector3(ix + nx * thickness * 1.05, y0, iz + nz * thickness * 1.05));
  }
  const positions: number[] = [];
  for (const L of loops) for (const v of L) positions.push(v.x, v.y, v.z);
  const index: number[] = [];
  for (let l = 0; l < 4; l++) {
    const l1 = (l + 1) % 4;
    for (let i = 0; i < n; i++) {
      const i1 = (i + 1) % n;
      const a = l * n + i, b = l * n + i1, c = l1 * n + i1, d = l1 * n + i;
      index.push(a, b, c, a, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  fixWinding(g);
  g.computeVertexNormals();
  return g;
}

function sphere(center: THREE.Vector3, r: number) {
  const g = new THREE.SphereGeometry(r, 14, 10);
  g.translate(center.x, center.y, center.z);
  g.deleteAttribute("uv");
  return g;
}

/** Height (mm, along the normal) of the stone's girdle plane above the band surface. */
export function girdleHeight(stone: Stone, cut: CutGeom) {
  const w = stone.size;
  const pav = -cut.bottom * w;
  const crown = cut.crown * w;
  switch (stone.setting) {
    case "prong4":
    case "prong6":
      return pav + 0.25 + stone.lift;
    case "bezel":
      return pav * 0.8 + stone.lift + 0.1;
    case "flush":
      // gypsy setting: the girdle sits just under the surface, so almost the whole crown shows
      return -Math.min(0.1, crown * 0.2) + stone.lift;
    default:
      return pav * 0.45 + stone.lift;
  }
}

/** How far a stone's girdle reaches (mm) from its centre in direction `angle` of its own plane (radians, from local x towards z). */
export function girdleReach(cut: CutGeom, angle: number, size: number) {
  // where a ray from the centre crosses the outline (the outline's points can be far apart, as
  // along an emerald's sides, so the nearest point by angle isn't good enough)
  const dx = Math.cos(angle), dy = Math.sin(angle);
  let best = 0;
  const o = cut.outline;
  for (let i = 0; i < o.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length];
    const ex = b.x - a.x, ey = b.y - a.y;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = (a.x * ey - a.y * ex) / den; // along the ray
    const u = (a.x * dy - a.y * dx) / den; // along the edge
    if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
  }
  return (best || outlineAt(cut, angle, 1).length()) * size;
}

function outlineAt(cut: CutGeom, angle: number, scale: number) {
  // outline point whose polar angle is closest to `angle`
  let best = cut.outline[0], bd = Infinity;
  for (const p of cut.outline) {
    const d = Math.abs(Math.atan2(Math.sin(Math.atan2(p.y, p.x) - angle), Math.cos(Math.atan2(p.y, p.x) - angle)));
    if (d < bd) { bd = d; best = p; }
  }
  return new THREE.Vector2(best.x * scale, best.y * scale);
}

export function buildSetting(stone: Stone): THREE.BufferGeometry | null {
  const parts = buildSettingParts(stone);
  if (!parts.length) return null;
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** The closed parts of a stone's setting (prongs, rail, bezel…), each its own solid, in the stone's frame. */
export function buildSettingParts(stone: Stone): THREE.BufferGeometry[] {
  const cut = getCut(stone.cut);
  const w = stone.size;
  const gy = girdleHeight(stone, cut);
  const crown = cut.crown * w;
  const parts: THREE.BufferGeometry[] = [];
  const outline = cut.outline.map((p) => p.clone().multiplyScalar(w));
  if (stone.setting === "prong4" || stone.setting === "prong6") {
    const count = stone.setting === "prong4" ? 4 : 6;
    const pr = THREE.MathUtils.clamp(w * 0.075, 0.28, 0.7);
    const elongated = cut.length > 1.15;
    const angles: number[] = [];
    if (stone.cut === "pear") {
      // a V-prong on the point, one at the bottom of the round end, and the rest in mirrored pairs
      angles.push(Math.PI / 2, -Math.PI / 2);
      const pairs = (count - 2) / 2;
      for (let j = 0; j < pairs; j++) {
        const a = pairs === 1 ? -0.2 : -0.1 - j * 0.75;
        angles.push(a, Math.PI - a);
      }
    } else if (elongated && stone.cut === "marquise") {
      angles.push(Math.PI / 2);
      if (stone.cut === "marquise") angles.push(-Math.PI / 2);
      const rest = count - angles.length;
      for (let k = 0; k < rest; k++) {
        const side = k % 2 === 0 ? 1 : -1;
        const step = Math.floor(k / 2) + 1;
        const total = Math.ceil(rest / 2) + 1;
        angles.push((side > 0 ? 0 : Math.PI) + (step / total - 0.5) * 1.6 * side);
      }
    } else {
      for (let k = 0; k < count; k++) angles.push((k / count) * Math.PI * 2 + (count === 4 ? Math.PI / 4 : Math.PI / 6));
    }
    const pav = -cut.bottom * w;
    for (const a of angles) {
      const o = outlineAt(cut, a, w);
      const dir = o.clone().normalize();
      const len = o.length();
      const top = new THREE.Vector3(o.x + dir.x * pr * 0.25, gy + crown * 0.42, o.y + dir.y * pr * 0.25);
      const mid = new THREE.Vector3(o.x + dir.x * pr * 0.95, gy - 0.05, o.y + dir.y * pr * 0.95);
      const low = new THREE.Vector3(dir.x * (len * 0.72 + pr * 0.5), gy - pav * 0.65, dir.y * (len * 0.72 + pr * 0.5));
      const base = new THREE.Vector3(dir.x * len * 0.5, -0.6, dir.y * len * 0.5);
      const curve = new THREE.CatmullRomCurve3([base, low, mid, top]);
      const pts = curve.getPoints(18);
      parts.push(closedTube(pts, (t) => pr * (1.25 - 0.3 * t), 12));
      parts.push(sphere(top, pr * 1.08));
    }
    // gallery rail under the girdle
    const railY = gy - pav * 0.55;
    if (railY > 0.35) {
      const loopPts = cut.outline.filter((_, i) => i % 2 === 0).map((p) => new THREE.Vector3(p.x * w * 0.78, railY, p.y * w * 0.78));
      parts.push(closedTube(loopPts, () => pr * 0.6, 8, true));
    }
  } else if (stone.setting === "bezel") {
    const t = THREE.MathUtils.clamp(w * 0.07, 0.4, 0.9);
    // a halo stone's cup hangs round its pavilion; a bezel otherwise runs down into the surface
    const bottom = stone.cup ? gy + cut.bottom * w * 0.75 : -0.6;
    parts.push(outlineWall(outline, 1.015, t, bottom, gy + crown * 0.38, t * 0.35));
  } else if (stone.setting === "flush") {
    // a gypsy setting is a thin burnished lip over the girdle, not a collar
    const t = THREE.MathUtils.clamp(w * 0.03, 0.1, 0.25);
    parts.push(outlineWall(outline, 0.995, t, gy - 0.6, Math.max(gy + crown * 0.15, 0.03), w * 0.02 + 0.03));
  }
  if (stone.cut === "pearl" && stone.setting !== "none") {
    // peg cup
    parts.push(outlineWall(outline, 0.32, 0.25, -0.5, gy - w * 0.38, 0));
  }
  for (const p of parts) {
    if (p.attributes.uv) p.deleteAttribute("uv");
    if (!p.index) p.setIndex([...Array(p.attributes.position.count).keys()]);
  }
  return parts;
}
