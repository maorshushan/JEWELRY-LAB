// Path-traced studio render (like Blender's Cycles): light bounces between metal,
// gems and floor, gems refract with their real index of refraction, and the image
// converges progressively. Runs in its own WebGL context, separate from the editor view.
import * as THREE from "three";
import { PhysicalCamera, WebGLPathTracer } from "three-gpu-pathtracer";
import type { Design } from "../types";
import { buildParts } from "../export/exporters";
import { FINISHES, gemById, metalById } from "../data/materials";
import { inlayMaterialParams } from "../scene/inlayMaterial";
import { envOf, envRotationOf, exposureOf, type Lighting } from "../runtime";
import { loadHDR } from "../scene/hdr";
import { sweepGeometry, sweepRotation } from "../scene/sweep";

export type RenderFrame = "view" | "square" | "portrait" | "landscape";
export type RenderDof = "off" | "subtle" | "strong";
export type RenderBackground = "studio" | "transparent";

export interface RenderOptions {
  longSide: number;
  samples: number;
  frame: RenderFrame;
  dof: RenderDof;
  background: RenderBackground;
}

export interface RenderView {
  camera: THREE.PerspectiveCamera;
  target: THREE.Vector3;
  aspect: number; // width / height of the editor view
}

export interface RenderProgress {
  phase: "building" | "compiling" | "rendering" | "done";
  samples: number;
  target: number;
  seconds: number;
}

export const FRAME_ASPECT: Record<Exclude<RenderFrame, "view">, number> = { square: 1, portrait: 4 / 5, landscape: 3 / 2 };

function metalMaterial(id: string, customColor: string | null, finish: keyof typeof FINISHES) {
  const m = metalById(id);
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(customColor ?? m.color),
    metalness: 1,
    roughness: Math.max(0.025, FINISHES[finish].roughness * 0.85),
  });
}

function gemMaterial(gemId: string, color: string | undefined) {
  const gem = gemById(gemId);
  const c = new THREE.Color(color ?? gem.color);
  if (gem.kind === "faceted") {
    const lum = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;
    if (lum < 0.02) {
      // black diamond and other opaque dark stones: a glossy dark surface
      return new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.03, ior: gem.ior, specularIntensity: 1 });
    }
    return new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      metalness: 0,
      roughness: 0,
      transmission: 1,
      ior: gem.ior,
      thickness: 1,
      // body colour is defined as seen through ~3 mm of stone
      attenuationColor: c,
      attenuationDistance: 3,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    color: c,
    roughness: gem.roughness ?? 0.2,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    iridescence: gem.kind === "opal" ? 1 : gem.kind === "pearl" ? 0.45 : 0,
    iridescenceIOR: gem.kind === "pearl" ? 1.3 : 1.8,
    iridescenceThicknessRange: gem.kind === "pearl" ? [250, 500] : [150, 1100],
    sheen: gem.kind === "pearl" ? 1 : 0,
    sheenColor: new THREE.Color("#fff6ee"),
    sheenRoughness: 0.4,
    transmission: gem.id === "moonstone" ? 0.35 : 0,
    thickness: 2,
  });
}

/**
 * Studio softboxes: bright panels above the piece and behind the camera, out of the frame. Cut
 * stones look dark unless something bright sits where their facets reflect, which in a real
 * studio is exactly what softboxes and white cards are for. Metal picks up long clean highlights.
 */
function addSoftboxes(scene: THREE.Scene, bounds: THREE.Box3, camPos: THREE.Vector3, disposables: { dispose(): void }[], stones: boolean) {
  const c = bounds.getCenter(new THREE.Vector3());
  const R = Math.max(4, bounds.getSize(new THREE.Vector3()).length() / 2);
  const level = stones ? 4.2 : 2.6;
  const panel = (w: number, h: number, pos: THREE.Vector3, k: number) => {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: level * k, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = "softbox";
    mesh.position.copy(pos);
    mesh.lookAt(c);
    scene.add(mesh);
    disposables.push(g, m);
  };
  // overhead, high enough to stay out of the frame
  panel(R * 4, R * 4, c.clone().add(new THREE.Vector3(0, R * 9, 0)), 1);
  // two strips behind the camera, up and to either side: the key and fill
  const dir = camPos.clone().sub(c).setY(0);
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
  dir.normalize();
  const dist = Math.max(camPos.distanceTo(c) * 1.35, R * 6);
  for (const [turn, k] of [[0.75, 1], [-0.85, 0.6]] as const) {
    const d = dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
    panel(R * 1.6, R * 4.5, c.clone().addScaledVector(d, dist).add(new THREE.Vector3(0, dist * 0.55, 0)), k);
  }
}

/** Build a standalone scene of the piece at export detail, with a floor and the studio light. */
export async function buildRenderScene(design: Design, light: Lighting, background: RenderBackground, camPos: THREE.Vector3) {
  const env = envOf(light.envId);
  const parts = buildParts(design, "export");
  const scene = new THREE.Scene();
  const disposables: { dispose(): void }[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    scene.add(mesh);
    disposables.push(g, m);
    return mesh;
  };
  add(parts.ring, metalMaterial(design.metal.id, design.metal.customColor, design.metal.finish), "band");
  parts.settings.forEach((g, i) => {
    const id = parts.settingMetals[i];
    add(g, metalMaterial(id ?? design.metal.id, id ? null : design.metal.customColor, design.metal.finish), "setting_" + i);
  });
  parts.stones.forEach((s, i) => add(s.geometry, gemMaterial(s.gem, s.color), "stone_" + i));
  parts.inlays.forEach((p, i) => {
    add(p.geometry, new THREE.MeshPhysicalMaterial(inlayMaterialParams(p.inlay, design.metal)), "inlay_" + i);
  });

  const bounds = new THREE.Box3().setFromObject(scene);
  if (background === "studio") {
    // a studio sweep (floor curving up into a back wall) turned to stand behind the piece: no
    // horizon line. Scaled up for big pieces like bracelets. From below the floor (looking at
    // the underside) there is no floor, as in the editor: just the studio colour.
    if (camPos.y > bounds.min.y + 0.5) {
      const size = bounds.getSize(new THREE.Vector3());
      const k = Math.max(1, Math.max(size.x, size.y) / 22);
      const sweepG = sweepGeometry().scale(k, k, k).rotateY(sweepRotation(camPos)).translate(0, bounds.min.y - 0.02, 0);
      add(sweepG, new THREE.MeshStandardMaterial({ color: env.floor, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }), "floor");
    }
    scene.background = new THREE.Color(env.background);
  } else {
    scene.background = null;
  }

  addSoftboxes(scene, bounds, camPos, disposables, parts.stones.length > 0);

  const tex = await loadHDR(import.meta.env.BASE_URL + env.file);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = tex;
  scene.environmentRotation.set(0, envRotationOf(light), 0);
  return { scene, bounds, exposure: exposureOf(light), dispose: () => disposables.forEach((d) => d.dispose()) };
}

export function outputSize(opts: RenderOptions, viewAspect: number) {
  const aspect = opts.frame === "view" ? viewAspect : FRAME_ASPECT[opts.frame];
  const w = aspect >= 1 ? opts.longSide : Math.round(opts.longSide * aspect);
  const h = aspect >= 1 ? Math.round(opts.longSide / aspect) : opts.longSide;
  return { width: Math.max(16, w), height: Math.max(16, h), aspect };
}

/** A camera matching the editor view, widened when needed so the new frame keeps everything in view. */
function makeCamera(view: RenderView, aspect: number, scene: THREE.Scene, dof: RenderDof) {
  const src = view.camera;
  const cam = new PhysicalCamera(src.fov, aspect, 0.5, 1000);
  cam.position.copy(src.position);
  cam.quaternion.copy(src.quaternion);
  if (aspect < view.aspect) {
    const t = Math.tan(THREE.MathUtils.degToRad(src.fov / 2)) * (view.aspect / aspect);
    cam.fov = THREE.MathUtils.radToDeg(Math.atan(t) * 2);
  }
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  // focus on whatever is under the centre of the frame (the ring), else on the orbit target
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(0, 0), cam);
  const hits = ray.intersectObjects(scene.children.filter((o) => o.name !== "floor" && o.name !== "softbox"), false);
  cam.focusDistance = hits[0]?.distance ?? cam.position.distanceTo(view.target);
  cam.apertureBlades = 7;
  if (dof === "off") cam.fStop = 1e6;
  else cam.bokehSize = dof === "subtle" ? 0.45 : 1.4; // aperture size in mm (scene units)
  return cam;
}

export interface RenderJob {
  canvas: HTMLCanvasElement;
  size: { width: number; height: number };
  cancel(): void;
  toBlob(): Promise<Blob | null>;
}

export async function startRender(
  canvas: HTMLCanvasElement,
  design: Design,
  light: Lighting,
  view: RenderView,
  opts: RenderOptions,
  onProgress: (p: RenderProgress) => void,
  signal: AbortSignal,
): Promise<RenderJob | null> {
  let cancelled = false;
  let raf = 0;
  const t0 = performance.now();
  const secs = () => (performance.now() - t0) / 1000;
  onProgress({ phase: "building", samples: 0, target: opts.samples, seconds: 0 });

  const { width, height, aspect } = outputSize(opts, view.aspect);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.setClearColor(0x000000, 0);

  const built = await buildRenderScene(design, light, opts.background, view.camera.position);
  if (signal.aborted) {
    built.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    return null;
  }
  renderer.toneMappingExposure = built.exposure;
  const camera = makeCamera(view, aspect, built.scene, opts.dof);

  const tracer = new WebGLPathTracer(renderer);
  // split big images into tiles so each GPU submission stays short (keeps the page responsive)
  const tiles = Math.max(1, Math.min(4, Math.ceil(Math.sqrt((width * height) / (1280 * 1280)))));
  tracer.tiles.set(tiles, tiles);
  tracer.bounces = 8;
  tracer.transmissiveBounces = 16;
  tracer.filterGlossyFactor = 0.35; // tames fireflies from tiny bright highlights
  tracer.renderDelay = 0;
  tracer.fadeDuration = 0;
  tracer.minSamples = 1;
  tracer.dynamicLowRes = false;
  tracer.rasterizeScene = true;
  await new Promise((r) => setTimeout(r, 30)); // let the "building" status paint before the BVH build blocks
  tracer.setScene(built.scene, camera);

  const cleanup = () => {
    cancelAnimationFrame(raf);
    tracer.dispose();
    built.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    cleanup();
  };
  signal.addEventListener("abort", cancel);
  if (signal.aborted) {
    cancel();
    return null;
  }

  const tick = () => {
    if (cancelled) return;
    tracer.renderSample();
    const samples = Math.floor(tracer.samples);
    if (samples >= opts.samples) {
      onProgress({ phase: "done", samples, target: opts.samples, seconds: secs() });
      return;
    }
    onProgress({ phase: (tracer as unknown as { isCompiling: boolean }).isCompiling || samples === 0 ? "compiling" : "rendering", samples, target: opts.samples, seconds: secs() });
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    canvas,
    size: { width, height },
    cancel,
    toBlob: () => new Promise((r) => canvas.toBlob(r, "image/png")),
  };
}
