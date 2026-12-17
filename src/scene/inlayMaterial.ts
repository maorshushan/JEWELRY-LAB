import * as THREE from "three";
import { FINISHES, inlayById, metalById } from "../data/materials";
import type { Inlay, MetalChoice } from "../types";
import { PATTERN_TILE, patternTexture } from "./inlayTextures";

export interface InlayMeshData {
  inlay: Inlay;
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  index: Uint32Array;
  length: number;
  closed: boolean;
}

/** A metal inlay stands out from the band by finish: satin in a polished band, polished otherwise. */
export function inlayFinish(inlay: Inlay, band: MetalChoice) {
  return inlay.finish ?? (band.finish === "polished" ? "satin" : "polished");
}

/**
 * Geometry for an inlay strip, with texture coordinates in tiles of its pattern. On a closed
 * loop the tile length is stretched a little so a whole number of tiles fits: no seam.
 */
export function inlayGeometry(m: InlayMeshData) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(m.positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(m.normals, 3));
  const pattern = inlayById(m.inlay.material).pattern;
  const [tu0, tv] = pattern ? PATTERN_TILE[pattern] : [10, 10];
  const tu = m.closed && m.length > 0 ? m.length / Math.max(1, Math.round(m.length / tu0)) : tu0;
  const uv = new Float32Array(m.uvs.length);
  for (let k = 0; k < uv.length; k += 2) {
    uv[k] = m.uvs[k] / tu;
    uv[k + 1] = m.uvs[k + 1] / tv + 0.5;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}

/** Physical material for an inlay; shared by the live view, the path tracer and GLB export. */
export function inlayMaterialParams(inlay: Inlay, band: MetalChoice, seed = 0): THREE.MeshPhysicalMaterialParameters {
  const p = inlayById(inlay.material);
  const color = new THREE.Color(inlay.color ?? p.color);
  const map = p.pattern ? patternTexture(p.pattern, color, seed) : null;
  if (p.metal) {
    const fin = FINISHES[inlayFinish(inlay, band)];
    return {
      color: map ? new THREE.Color(1, 1, 1) : new THREE.Color(inlay.color ?? metalById(p.metal).color),
      map,
      metalness: 1,
      roughness: Math.max(fin.roughness, p.pattern ? 0.22 : 0),
      anisotropy: fin.anisotropy,
      anisotropyRotation: Math.PI / 2,
    };
  }
  return {
    color: map ? new THREE.Color(1, 1, 1) : color,
    map,
    roughness: p.roughness,
    metalness: 0,
    clearcoat: p.clearcoat ?? 0,
    clearcoatRoughness: 0.05,
    iridescence: p.iridescence ?? 0,
    iridescenceIOR: 1.6,
    iridescenceThicknessRange: [200, 900],
    emissive: p.emissive ? color : new THREE.Color(0),
    emissiveIntensity: p.emissive ?? 0,
  };
}

/** The density used for weight when the inlay is metal, else null. */
export function inlayMetalDensity(inlay: Inlay) {
  const p = inlayById(inlay.material);
  return p.metal ? metalById(p.metal).density : null;
}
