// One solid metal body for printing and casting: the band (or plate) with every prong, bezel and
// extra part merged into it, and, optionally, a seat cut for every stone with a light hole under it
// (what jewellery CAD tools call "cutters"). The booleans run in Manifold (WebAssembly), which always
// returns a closed, oriented solid, loaded only when this export is used.
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Design } from "../types";
import type { ExportParts } from "./exporters";
import { buildSettingParts, girdleHeight } from "../geometry/settings";
import { getCut } from "../gems/cuts";
import { stoneMatrix } from "../scene/Stones";

type Wasm = Awaited<ReturnType<typeof import("manifold-3d").default>>;
type Solid = InstanceType<Wasm["Manifold"]>;

let wasm: Promise<Wasm> | null = null;
function loadManifold() {
  wasm ??= (async () => {
    const [{ default: Module }, { default: url }] = await Promise.all([import("manifold-3d"), import("manifold-3d/manifold.wasm?url")]);
    const m = await Module({ locateFile: () => url });
    m.setup();
    return m;
  })();
  return wasm;
}

/** A closed three.js mesh as a Manifold solid, or null if it isn't one (open or self-crossing). */
function toSolid(M: Wasm, g: THREE.BufferGeometry): Solid | null {
  let c = new THREE.BufferGeometry();
  c.setAttribute("position", g.attributes.position.clone());
  if (g.index) c.setIndex(g.index.clone());
  c = mergeVertices(c, 1e-5);
  const pos = c.attributes.position.array as Float32Array;
  const idx = c.index!.array;
  const mesh = new M.Mesh({ numProp: 3, vertProperties: new Float32Array(pos), triVerts: new Uint32Array(idx) });
  c.dispose();
  try {
    const s = new M.Manifold(mesh.merge());
    return s.isEmpty() ? (s.delete(), null) : s;
  } catch {
    return null;
  }
}

/** The convex hull of some points: always a valid solid. */
function hullOf(M: Wasm, pts: THREE.Vector3[]): Solid {
  return M.Manifold.hull(pts.map((p) => [p.x, p.y, p.z] as [number, number, number]));
}

/** Union many solids at once (Manifold batches them), freeing the inputs. */
function unionAll(M: Wasm, list: Solid[]): Solid | null {
  if (!list.length) return null;
  const u = M.Manifold.union(list);
  list.forEach((s) => s.delete());
  return u;
}

/** Seats: the stone itself, a hair larger, and a light hole under it running down through the metal. */
function cutters(M: Wasm, design: Design, parts: ExportParts): Solid[] {
  const s0 = design.shape;
  const thick = Math.max(s0.thickness, s0.topThickness ?? s0.thickness, parts.build.ctx.plate?.T ?? 0);
  const out: Solid[] = [];
  for (const s of design.stones.filter((x) => !x.hidden)) {
    const cut = getCut(s.cut);
    const gy = girdleHeight(s, cut);
    const pos = cut.geometry.attributes.position;
    for (const twin of s.mirror ? [false, true] : [false]) {
      const m = stoneMatrix(parts.build, s, twin);
      // The seat is the stone a hair wider (0.03 of its size), the culet exactly where the stone's is.
      // Prongs hold the crown, so their seat follows it (a notch in each prong). Everywhere else the
      // seat runs straight up from the girdle and out through the surface, so the stone drops in from
      // above; the setter then closes the metal over it (burnishing a bezel or flush seat).
      const seat: THREE.Vector3[] = [];
      const pt = (x: number, y: number, z: number) => seat.push(new THREE.Vector3(x * s.size * 1.03, y * s.size + gy, z * s.size * 1.03).applyMatrix4(m));
      const prongs = s.setting === "prong4" || s.setting === "prong6";
      for (let i = 0; i < pos.count; i++) if (prongs || pos.getY(i) < 0) pt(pos.getX(i), pos.getY(i), pos.getZ(i));
      if (!prongs) {
        const up = (cut.crown * s.size + thick + 1) / s.size;
        for (const o of cut.outline) {
          pt(o.x, 0, o.y);
          pt(o.x, up, o.y);
        }
      }
      out.push(hullOf(M, seat));
      const culet = gy + cut.bottom * s.size;
      const top = culet + s.size * 0.25, bottom = culet - (thick * 1.8 + s.size * 0.25);
      const r = s.size * 0.28;
      const hole: THREE.Vector3[] = [];
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        hole.push(new THREE.Vector3(Math.cos(a) * r, top, Math.sin(a) * r).applyMatrix4(m));
        hole.push(new THREE.Vector3(Math.cos(a) * r, bottom, Math.sin(a) * r).applyMatrix4(m));
      }
      out.push(hullOf(M, hole));
    }
  }
  return out;
}

export interface SolidResult {
  geometry: THREE.BufferGeometry;
  /** parts that weren't closed solids and were left out of the merge (exported as they are) */
  loose: THREE.BufferGeometry[];
}

/** The whole metal as one closed mesh, with stone seats cut into it when `seats` is set. */
export async function metalSolid(design: Design, parts: ExportParts, seats: boolean): Promise<SolidResult> {
  const M = await loadManifold();
  const loose: THREE.BufferGeometry[] = [];
  const add = (list: Solid[], g: THREE.BufferGeometry) => {
    const s = toSolid(M, g);
    if (s) list.push(s);
    else loose.push(g);
  };
  const metal: Solid[] = [];
  add(metal, parts.ring);
  for (const s of design.stones.filter((x) => !x.hidden)) {
    for (const twin of s.mirror ? [false, true] : [false]) {
      const m = stoneMatrix(parts.build, s, twin);
      for (const g of buildSettingParts(s)) add(metal, g.applyMatrix4(m));
    }
  }
  // extra metal of the piece itself (a hoop's post, openwork, a pendant's loop)
  for (const g of parts.settings.slice(parts.settings.length - parts.extraCount)) add(metal, g);
  let body = unionAll(M, metal)!;
  if (seats) {
    const cut = unionAll(M, cutters(M, design, parts));
    if (cut) {
      const b = body.subtract(cut);
      body.delete();
      cut.delete();
      body = b;
    }
  }
  const mesh = body.getMesh();
  body.delete();
  const g = new THREE.BufferGeometry();
  const np = mesh.numProp;
  const vp = mesh.vertProperties;
  const positions = new Float32Array((vp.length / np) * 3);
  for (let i = 0, j = 0; i < vp.length; i += np, j += 3) {
    positions[j] = vp[i];
    positions[j + 1] = vp[i + 1];
    positions[j + 2] = vp[i + 2];
  }
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
  g.computeVertexNormals();
  return { geometry: g, loose };
}
