import * as THREE from "three";
import { create } from "zustand";
import type { RingBuild } from "./geometry/ring";
import type { Stone } from "./types";
import type { SnapGuides } from "./geometry/snap";

// Non-serialisable runtime objects shared between the scene and the UI.
interface Runtime {
  build: RingBuild | null;
  envCube: THREE.CubeTexture | THREE.Texture | null;
  envRotation: number;
  ringMesh: THREE.Mesh | null;
  gl: THREE.WebGLRenderer | null;
  scene: THREE.Scene | null;
  camera: THREE.Camera | null;
  fps: number;
  setDpr: ((dpr: number) => void) | null;
  dpr: number;
  /** stones a tool (pavé row, scatter) would add, shown as see-through ghosts until added */
  previewStones: Stone[] | null;
  /** guide lines to draw while a dragged stone is snapped */
  snapGuides: SnapGuides | null;
  set(p: Partial<Omit<Runtime, "set">>): void;
}

export const useRuntime = create<Runtime>((set) => ({
  build: null,
  envCube: null,
  envRotation: 0,
  ringMesh: null,
  gl: null,
  scene: null,
  camera: null,
  fps: 60,
  setDpr: null,
  dpr: 1,
  previewStones: null,
  snapGuides: null,
  set: (p) => set(p),
}));

export const stoneMeshes = new Set<THREE.Object3D>();

export interface EnvPreset {
  id: string;
  name: string;
  file: string;
  rotationY: number;
  exposure: number;
  background: string;
  floor: string;
}

// Studio lighting HDRs from Mobicat's Jewels (MIT).
export const ENVS: EnvPreset[] = [
  { id: "softbox", name: "Studio softbox", file: "hdr/softbox-compact.hdr", rotationY: 0, exposure: 0.98, background: "#e1e2da", floor: "#b3b1a6" },
  { id: "window", name: "Window light", file: "hdr/window-compact.hdr", rotationY: 0, exposure: 1, background: "#e7e8ea", floor: "#bbbcc0" },
  { id: "spotlights", name: "Jewelry spotlights", file: "hdr/spotlights-compact.hdr", rotationY: -0.18, exposure: 1, background: "#b9bfc7", floor: "#868a90" },
  { id: "gallery", name: "Warm gallery", file: "hdr/gallery-compact.hdr", rotationY: 0.14, exposure: 0.96, background: "#d9cec0", floor: "#b2a597" },
  { id: "darkfield", name: "Darkfield", file: "hdr/darkfield-compact.hdr", rotationY: 0, exposure: 1.07, background: "#363a40", floor: "#25282c" },
];

if (import.meta.env.DEV && typeof window !== "undefined") {
  (window as unknown as Record<string, unknown>).__rs = { stoneMeshes, useRuntime };
}

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__runtime = useRuntime;
