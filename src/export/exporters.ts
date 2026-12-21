import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";
import { OBJExporter } from "three/examples/jsm/exporters/OBJExporter.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { strToU8, zipSync } from "fflate";
import type { Design, Inlay } from "../types";
import { buildRing, meshVolume, minWall, type RingBuild, type Resolution } from "../geometry/ring";
import { buildSetting, girdleHeight } from "../geometry/settings";
import { caratWeight, getCut } from "../gems/cuts";
import { gemById, metalById, METALS } from "../data/materials";
import { inlayGeometry, inlayMaterialParams } from "../scene/inlayMaterial";
import { stoneMatrix } from "../scene/Stones";
import { useRuntime } from "../runtime";
import { useStore } from "../store";
import { kindInfo } from "../data/kinds";

export interface ExportParts {
  build: RingBuild;
  ring: THREE.BufferGeometry;
  settings: THREE.BufferGeometry[]; // already in ring space (mm)
  settingMetals: (string | null)[]; // per setting: its own metal id, or null for the band's metal
  /** how many of `settings` (at the end) are extra metal parts of the piece itself, like a hoop's ear post */
  extraCount: number;
  stones: { geometry: THREE.BufferGeometry; gem: string; color?: string }[];
  inlays: { geometry: THREE.BufferGeometry; material: string; color?: string; inlay: Inlay }[];
}

export function buildParts(design: Design, res: Resolution = "export"): ExportParts {
  const build = buildRing(design, res);
  // an openwork pendant has no solid body: its openwork piece is the body
  const bodyless = build.bodyless !== undefined;
  const body = bodyless ? build.extras[0] : build;
  const ring = new THREE.BufferGeometry();
  ring.setAttribute("position", new THREE.BufferAttribute(body.positions, 3));
  ring.setAttribute("normal", new THREE.BufferAttribute(body.normals, 3));
  ring.setIndex(new THREE.BufferAttribute(body.index, 1));
  const settings: THREE.BufferGeometry[] = [];
  const settingMetals: (string | null)[] = [];
  const stones: ExportParts["stones"] = [];
  for (const s of design.stones.filter((x) => !x.hidden)) {
    for (const twin of s.mirror ? [false, true] : [false]) {
      const m = stoneMatrix(build, s, twin);
      const set = buildSetting(s);
      if (set) {
        settings.push(set.applyMatrix4(m));
        settingMetals.push(s.settingMetal ?? null);
      }
      const cut = getCut(s.cut);
      const g = cut.geometry.clone();
      g.scale(s.size, s.size, s.size);
      g.translate(0, girdleHeight(s, cut), 0);
      g.applyMatrix4(m);
      stones.push({ geometry: g, gem: s.gem, color: s.color });
    }
  }
  const inlays = build.inlayMeshes.map((im) => ({ geometry: inlayGeometry(im), material: im.inlay.material, color: im.inlay.color, inlay: im.inlay }));
  const extras = bodyless ? build.extras.slice(1) : build.extras;
  for (const x of extras) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(x.positions, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(x.normals, 3));
    g.setIndex(new THREE.BufferAttribute(x.index, 1));
    settings.push(g);
    settingMetals.push(null);
  }
  return { build, ring, settings, settingMetals, stones, inlays, extraCount: extras.length };
}

const vol = (g: THREE.BufferGeometry) => Math.abs(meshVolume(g.attributes.position.array, g.index ? g.index.array : null));

export interface WeightReport {
  bandMm3: number;
  settingsMm3: number;
  metalMm3: number;
  grams: number;
  carats: number;
  stoneCount: number;
  minWall: number;
  dims: { x: number; y: number; z: number };
  pieces: number; // 2 for earrings: every figure covers the pair
  byMetal: { id: string; name: string; grams: number }[];
}

export function weightReport(design: Design): WeightReport {
  const parts = buildParts(design, "normal");
  const nSet = parts.settings.length - parts.extraCount;
  const pieces = kindInfo(design).pair ? 2 : 1;
  const bandMm3 = (vol(parts.ring) + parts.settings.slice(nSet).reduce((a, g) => a + vol(g), 0)) * pieces;
  // prongs and bezels sink ~0.6 mm into the band; subtract a small overlap allowance
  const settingsMm3 = parts.settings.slice(0, nSet).reduce((a, g) => a + vol(g), 0) * 0.88 * pieces;
  const metalMm3 = bandMm3 + settingsMm3;
  const density = metalById(design.metal.id).density;
  let carats = 0, count = 0;
  for (const s of design.stones.filter((x) => !x.hidden)) {
    const n = s.mirror ? 2 : 1;
    carats += caratWeight(s.cut, s.size, gemById(s.gem).density) * n * pieces;
    count += n * pieces;
  }
  const box = new THREE.Box3().setFromBufferAttribute(parts.ring.attributes.position as THREE.BufferAttribute);
  for (const g of parts.settings) {
    g.computeBoundingBox();
    box.union(g.boundingBox!);
  }
  const size = box.getSize(new THREE.Vector3());
  const report: WeightReport = {
    bandMm3, settingsMm3, metalMm3,
    grams: (metalMm3 / 1000) * density,
    carats, stoneCount: count, pieces,
    minWall: minWall(parts.build),
    dims: { x: size.x, y: size.y, z: size.z },
    byMetal: METALS.map((m) => ({ id: m.id, name: m.name, grams: (metalMm3 / 1000) * m.density })),
  };
  parts.settings.forEach((g) => g.dispose());
  parts.stones.forEach((s) => s.geometry.dispose());
  return report;
}

function download(data: BlobPart, name: string, type: string) {
  const blob = new Blob([data], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

const safeName = (d: Design) => (d.name || "ring").replace(/[^\w-]+/g, "_").toLowerCase();

/** What a 3D print/CAD export holds. */
export type ExportMode = "metal" | "all" | "stones";

/**
 * The named closed shells of an export. The metal is one merged solid (band, settings and extra
 * parts unioned), with a seat and light hole cut for every stone when `seats` is set, as casting
 * files are. Stones come as separate shells, for setting them in the wax or for rendering.
 */
export async function exportShells(design: Design, mode: ExportMode, seats: boolean) {
  const parts = buildParts(design);
  const shells: { name: string; geometry: THREE.BufferGeometry }[] = [];
  if (mode !== "stones") {
    const { metalSolid } = await import("./solid");
    const { geometry, loose } = await metalSolid(design, parts, seats && parts.stones.length > 0);
    shells.push({ name: "Metal", geometry });
    loose.forEach((g, i) => shells.push({ name: "Metal part " + (i + 2), geometry: g }));
  }
  if (mode !== "metal") parts.stones.forEach((st, i) => shells.push({ name: `Stone ${i + 1} (${gemById(st.gem).name})`, geometry: st.geometry }));
  return shells;
}

const suffix = (mode: ExportMode) => (mode === "stones" ? "_stones" : mode === "all" ? "_with_stones" : "");

function shellGroup(shells: { name: string; geometry: THREE.BufferGeometry }[]) {
  const group = new THREE.Group();
  const m = new THREE.MeshStandardMaterial();
  for (const s of shells) {
    const mesh = new THREE.Mesh(s.geometry, m);
    mesh.name = s.name.replace(/[^\w-]+/g, "_");
    group.add(mesh);
  }
  return group;
}

export async function exportSTL(design: Design, mode: ExportMode, seats = true) {
  const shells = await exportShells(design, mode, seats);
  const data = new STLExporter().parse(shellGroup(shells), { binary: true }) as DataView;
  download(data.buffer as ArrayBuffer, safeName(design) + suffix(mode) + ".stl", "model/stl");
}

export async function exportOBJ(design: Design, mode: ExportMode, seats = true) {
  const shells = await exportShells(design, mode, seats);
  const text = new OBJExporter().parse(shellGroup(shells));
  download("# JEWELRY LAB export, units: millimetres\n" + text, safeName(design) + suffix(mode) + ".obj", "text/plain");
}

/** The piece as a three.js group with simple real-time materials, in mm (for glTF, USDZ and AR). */
export function showGroup(design: Design, res: Resolution = "high") {
  const parts = buildParts(design, res);
  const group = new THREE.Group();
  group.name = design.name;
  const metal = metalById(design.metal.id);
  const metalMat = new THREE.MeshStandardMaterial({ color: design.metal.customColor ?? metal.color, metalness: 1, roughness: design.metal.finish === "polished" ? 0.08 : 0.35 });
  const ring = new THREE.Mesh(parts.ring, metalMat);
  ring.name = "band";
  group.add(ring);
  parts.settings.forEach((g, i) => {
    const id = parts.settingMetals[i];
    const mat = id ? new THREE.MeshStandardMaterial({ color: metalById(id).color, metalness: 1, roughness: 0.1 }) : metalMat;
    const m = new THREE.Mesh(g, mat);
    m.name = "setting_" + i;
    group.add(m);
  });
  parts.stones.forEach((s, i) => {
    const gem = gemById(s.gem);
    const g = s.geometry.toNonIndexed();
    g.computeVertexNormals();
    const mat = new THREE.MeshPhysicalMaterial({
      color: s.color ?? gem.color, metalness: 0, roughness: 0.02,
      transmission: gem.kind === "faceted" ? 1 : 0, ior: Math.min(2.333, gem.ior), thickness: 1,
    });
    const m = new THREE.Mesh(g, mat);
    m.name = `stone_${i}_${gem.id}`;
    group.add(m);
  });
  parts.inlays.forEach((p, i) => {
    const m = new THREE.Mesh(p.geometry, new THREE.MeshPhysicalMaterial(inlayMaterialParams(p.inlay, design.metal)));
    m.name = "inlay_" + i;
    group.add(m);
  });
  return group;
}

export async function exportGLB(design: Design) {
  const group = showGroup(design, "high");
  group.scale.setScalar(0.001); // glTF uses metres
  const out = await new GLTFExporter().parseAsync(group, { binary: true });
  download(out as ArrayBuffer, safeName(design) + ".glb", "model/gltf-binary");
}

/** USDZ in metres, at real size, for AR Quick Look on iPhone and iPad. */
export async function usdzBlob(design: Design, zoom = 1) {
  const { USDZExporter } = await import("three/examples/jsm/exporters/USDZExporter.js");
  const group = showGroup(design, "mobile");
  // stand it upright on the floor/table the way it sits in the editor
  const holder = new THREE.Group();
  holder.add(group);
  group.scale.setScalar(0.001 * zoom);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  group.position.y -= box.min.y;
  const data = await new USDZExporter().parseAsync(holder);
  return new Blob([data as BlobPart], { type: "model/vnd.usdz+zip" });
}

/** 3MF (zip + XML), units mm. One object per closed shell. */
export async function export3MF(design: Design, mode: ExportMode, seats = true) {
  const shells = await exportShells(design, mode, seats);
  const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  let objects = "";
  let items = "";
  shells.forEach(({ geometry: g, name }, n) => {
    const p = g.attributes.position.array;
    const idx = g.index ? g.index.array : null;
    const vc = g.attributes.position.count;
    const verts: string[] = [];
    for (let i = 0; i < vc; i++) verts.push(`<vertex x="${p[i * 3].toFixed(4)}" y="${p[i * 3 + 1].toFixed(4)}" z="${p[i * 3 + 2].toFixed(4)}"/>`);
    const tris: string[] = [];
    const tc = idx ? idx.length / 3 : vc / 3;
    for (let t = 0; t < tc; t++) {
      const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      tris.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
    }
    const id = n + 1;
    objects += `<object id="${id}" type="model" name="${esc(name)}"><mesh><vertices>${verts.join("")}</vertices><triangles>${tris.join("")}</triangles></mesh></object>`;
    items += `<item objectid="${id}"/>`;
  });
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${esc(design.name)}</metadata><resources>${objects}</resources><build>${items}</build></model>`;
  const zip = zipSync({
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    "3D/3dmodel.model": strToU8(model),
  });
  download(zip.buffer as ArrayBuffer, safeName(design) + suffix(mode) + ".3mf", "model/3mf");
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

/**
 * Render the current view as a large PNG: finest ring mesh, no selection halo,
 * the canvas temporarily re-rendered at a high pixel ratio (bloom and tone mapping included).
 */
export async function savePhoto(longSide: number, name: string) {
  const rt = useRuntime.getState();
  const { gl, setDpr } = rt;
  if (!gl || !setDpr) return;
  const st = useStore.getState();
  const prev = { dpr: rt.dpr, selected: st.selectedStone, autoRotate: st.ui.autoRotate };
  const cssW = gl.domElement.clientWidth, cssH = gl.domElement.clientHeight;
  const ctx = gl.getContext();
  const maxSide = Math.min(ctx.getParameter(ctx.MAX_TEXTURE_SIZE), ctx.getParameter(ctx.MAX_RENDERBUFFER_SIZE), 8192);
  const dpr = Math.min(longSide, maxSide) / Math.max(cssW, cssH);
  st.select(null);
  st.setUI({ photo: true, autoRotate: false });
  try {
    for (let i = 0; i < 3; i++) await nextFrame();
    setDpr(dpr);
    for (let i = 0; i < 4; i++) await nextFrame();
    const blob = await new Promise<Blob | null>((r) => gl.domElement.toBlob(r, "image/png"));
    if (blob) download(blob, name.replace(/[^\w-]+/g, "_") + "_" + gl.domElement.width + "px.png", "image/png");
    return { width: gl.domElement.width, height: gl.domElement.height };
  } finally {
    setDpr(prev.dpr);
    useStore.getState().setUI({ photo: false, autoRotate: prev.autoRotate });
    if (prev.selected) useStore.getState().select(prev.selected);
  }
}

export function thumbnail(gl: THREE.WebGLRenderer, size = 320): string {
  const src = gl.domElement;
  const c = document.createElement("canvas");
  const s = Math.min(src.width, src.height);
  c.width = c.height = size;
  c.getContext("2d")!.drawImage(src, (src.width - s) / 2, (src.height - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL("image/jpeg", 0.82);
}
