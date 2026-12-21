// "Can this be made?": checks a caster and a setter would make before taking a piece, done on the
// geometry itself. They look at what cutting stone seats leaves of the metal: the tip of a stone
// coming out the inside of the band, a seat that runs into the band's edge, seats so close that no
// metal is left between them, and prongs too thin to cast.
import * as THREE from "three";
import { acceleratedRaycast, computeBoundsTree } from "three-mesh-bvh";
import type { Design, Stone } from "../types";
import { buildParts } from "./exporters";
import { girdleHeight, girdleReach } from "../geometry/settings";
import { getCut, type CutGeom } from "../gems/cuts";
import { stoneMatrix } from "../scene/Stones";
import { outlineGap } from "../geometry/outlineGap";

export interface MakeIssue {
  level: "error" | "warn";
  title: string;
  detail: string;
  stoneIds: string[];
}

/** Minimum metal a caster asks for, in mm. */
export const MIN = { prong: 0.7, seatEdge: 0.3, between: 0.1, under: 0.15 };

const extent = (cut: CutGeom, a: number, size: number) => girdleReach(cut, a, size);

const prongRadius = (s: Stone) => THREE.MathUtils.clamp(s.size * 0.075, 0.28, 0.7);
const seated = (s: Stone) => s.setting === "flush" || s.setting === "none" || s.setting === "bezel";

export function manufacturingCheck(design: Design): MakeIssue[] {
  const stones = design.stones.filter((s) => !s.hidden);
  if (!stones.length) return [];
  const parts = buildParts(design, "normal");
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const bvhMesh = (g: THREE.BufferGeometry) => {
    (g as unknown as { computeBoundsTree: typeof computeBoundsTree }).computeBoundsTree = computeBoundsTree;
    (g as unknown as { computeBoundsTree: () => void }).computeBoundsTree();
    const m = new THREE.Mesh(g, mat);
    m.raycast = acceleratedRaycast;
    return m;
  };
  const metal = [parts.ring, ...parts.settings.slice(parts.settings.length - parts.extraCount)].map(bvhMesh);
  // where the band's edges are is a matter of its shape, not of a texture on it (hammered dents
  // would read as gaps): the edge test uses the piece without surface filters
  const plain = design.filters.some((f) => f.enabled) ? buildParts({ ...design, filters: [] }, "normal") : null;
  const plainMetal = plain ? [plain.ring].map(bvhMesh) : null;
  const ray = new THREE.Raycaster();
  const hits = (o: THREE.Vector3, d: THREE.Vector3, on = metal) => {
    ray.set(o, d);
    // the same surface can be hit twice where triangles meet: keep hits at least 0.03 mm apart
    const out: THREE.Intersection[] = [];
    for (const h of ray.intersectObjects(on, false)) if (!out.length || h.distance - out[out.length - 1].distance > 0.03) out.push(h);
    return out;
  };

  const poke: string[] = [], thinUnder: { id: string; mm: number }[] = [];
  const edge: { id: string; mm: number }[] = [];
  const placed: { s: Stone; m: THREE.Matrix4; c: THREE.Vector3; cut: CutGeom; ring: THREE.Vector3[] }[] = [];
  for (const s of stones) {
    const cut = getCut(s.cut);
    const gy = girdleHeight(s, cut);
    for (const twin of s.mirror ? [false, true] : [false]) {
      const m = stoneMatrix(parts.build, s, twin);
      const toWorld = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(m);
      const down = new THREE.Vector3(0, -1, 0).transformDirection(m);
      placed.push({ s, m, c: toWorld(0, gy, 0), cut, ring: cut.outline.map((q) => toWorld(q.x * s.size, gy, q.y * s.size)) });
      if (!seated(s)) continue;
      // metal left between the culet and the inside (or back) of the piece
      const top = Math.max(gy + cut.crown * s.size, 0) + 0.5;
      const h = hits(toWorld(0, top, 0), down);
      if (h.length >= 2) {
        const backY = top - h[1].distance;
        const left = gy + cut.bottom * s.size - backY;
        if (left < 0.02) poke.push(s.id);
        else if (left < MIN.under) thinUnder.push({ id: s.id, mm: left });
      }
      // metal beside the girdle, out to the edge of the piece: only where the girdle is sunk into it
      if (gy > 0.05 || s.setting === "bezel") continue;
      const mp = plain ? stoneMatrix(plain.build, s, twin) : m;
      const downP = new THREE.Vector3(0, -1, 0).transformDirection(mp);
      let wall = Infinity;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const e = extent(cut, a, s.size) * 1.03;
        let w = 0;
        for (let d = 0.05; d <= 0.8 + 1e-6; d += 0.05) {
          const hh = hits(new THREE.Vector3(Math.cos(a) * (e + d), top, Math.sin(a) * (e + d)).applyMatrix4(mp), downP, plainMetal ?? metal);
          // past the edge the surface drops away (a rounded edge drops gradually)
          if (!hh.length || top - hh[0].distance < gy - 0.2) break;
          w = d;
        }
        wall = Math.min(wall, w);
      }
      if (wall < MIN.seatEdge) edge.push({ id: s.id, mm: wall });
    }
  }

  // metal between neighbouring seats, from the girdle outlines facing each other
  const overlap = new Set<string>(), close = new Set<string>();
  let worstGap = Infinity;
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const A = placed[i], B = placed[j];
      const reach = (A.s.size + B.s.size) * 0.75 + 1;
      if (A.c.distanceTo(B.c) > reach) continue;
      const dirIn = (P: typeof A, to: THREE.Vector3) => {
        const l = to.clone().applyMatrix4(P.m.clone().invert());
        return extent(P.cut, Math.atan2(l.z, l.x), P.s.size);
      };
      // along the line between the centres: a sure sign of overlap
      const along = A.c.distanceTo(B.c) - dirIn(A, B.c) - dirIn(B, A.c);
      if (along < -0.05) {  overlap.add(A.s.id); overlap.add(B.s.id); continue; }
      if (!seated(A.s) || !seated(B.s)) continue;
      const gap = outlineGap(A.ring, B.ring);
      if (gap < MIN.between) { close.add(A.s.id); close.add(B.s.id); worstGap = Math.min(worstGap, gap); }
    }
  }

  const thinProngs = stones.filter((s) => (s.setting === "prong4" || s.setting === "prong6") && prongRadius(s) * 2 * 0.95 < MIN.prong);

  mat.dispose();
  if (plain) {
    plain.settings.forEach((g) => g.dispose());
    plain.stones.forEach((x) => x.geometry.dispose());
  }
  for (const g of [parts.ring, ...parts.settings]) (g as unknown as { disposeBoundsTree?: () => void }).disposeBoundsTree?.();
  parts.settings.forEach((g) => g.dispose());
  parts.stones.forEach((x) => x.geometry.dispose());

  const n = (ids: string[] | Set<string>) => {
    const k = new Set(ids).size;
    return k === 1 ? "1 stone" : `${k} stones`;
  };
  const uniq = (ids: Iterable<string>) => [...new Set(ids)];
  const worst = (l: { mm: number }[]) => Math.min(...l.map((x) => x.mm)).toFixed(2);
  const out: MakeIssue[] = [];
  if (poke.length) out.push({ level: "error", title: `A stone's tip comes out the inside (${n(poke)})`, detail: "The point under the stone goes past the inside or back of the piece and would touch the skin. Raise the stone (Lift), use a smaller one, or make the metal thicker there.", stoneIds: uniq(poke) });
  if (overlap.size) out.push({ level: "error", title: `Stones overlap (${n(overlap)})`, detail: "Their girdles run into each other, so they can't both be set. Space them out or make them smaller.", stoneIds: uniq(overlap) });
  if (edge.length) out.push({ level: edge.some((e) => e.mm === 0) ? "error" : "warn", title: edge.some((e) => e.mm === 0) ? `A seat breaks through the edge (${n(edge.map((e) => e.id))})` : `Seats close to the edge: ${worst(edge)} mm (${n(edge.map((e) => e.id))})`, detail: `A sunk stone needs at least ${MIN.seatEdge} mm of metal around its girdle to hold it. Use a smaller stone, move it to the middle, or widen the band.`, stoneIds: uniq(edge.map((e) => e.id)) });
  if (close.size) out.push({ level: "warn", title: `Seats nearly touch: ${Math.max(0, worstGap).toFixed(2)} mm between (${n(close)})`, detail: `Leave at least ${MIN.between} mm of metal between seats, or the wall between them breaks when they're set. Space the stones out a little or make them smaller.`, stoneIds: uniq(close) });
  if (thinUnder.length) out.push({ level: "warn", title: `Little metal under a stone: ${worst(thinUnder)} mm (${n(thinUnder.map((t) => t.id))})`, detail: "The tip of the stone is very close to the inside or back. Raise it a little or make the metal thicker.", stoneIds: uniq(thinUnder.map((t) => t.id)) });
  if (thinProngs.length) out.push({ level: "warn", title: `Thin prongs: ${(Math.min(...thinProngs.map(prongRadius)) * 2 * 0.95).toFixed(2)} mm (${n(thinProngs.map((s) => s.id))})`, detail: `Cast prongs should be at least ${MIN.prong} mm thick. Small stones get thin prongs: use a bezel or flush setting for them, or larger stones.`, stoneIds: thinProngs.map((s) => s.id) });
  return out;
}
