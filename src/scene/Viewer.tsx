import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { RingBuild } from "../geometry/ring";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";
import { isMobileDevice, useStore } from "../store";
import { ENVS, useRuntime } from "../runtime";
import { RingModel } from "./RingModel";
import { PreviewStones, SnapGuideLines, Stones } from "./Stones";
import { Interaction } from "./Interaction";
import { loadHDR } from "./hdr";
import { sweepGeometry, sweepRotation } from "./sweep";

/* eslint-disable @typescript-eslint/no-explicit-any */
(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

function StudioEnvironment() {
  const envId = useStore((s) => s.ui.envId);
  const { gl, scene } = useThree();
  const env = ENVS.find((e) => e.id === envId) ?? ENVS[0];
  useEffect(() => {
    let cancelled = false;
    let rt: THREE.WebGLCubeRenderTarget | null = null;
    loadHDR(import.meta.env.BASE_URL + env.file).then((tex) => {
      if (cancelled) return;
      tex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = tex;
      scene.environmentRotation.set(0, env.rotationY * Math.PI * 2, 0);
      gl.toneMappingExposure = env.exposure;
      rt = new THREE.WebGLCubeRenderTarget(isMobileDevice ? 256 : 512, { type: THREE.HalfFloatType });
      rt.fromEquirectangularTexture(gl, tex);
      useRuntime.getState().set({ envCube: rt.texture, envRotation: env.rotationY * Math.PI * 2 });
    });
    return () => {
      cancelled = true;
      if (rt) setTimeout(() => rt?.dispose(), 500);
    };
  }, [env, gl, scene]);
  return <color attach="background" args={[env.background]} />;
}

/** Bounds of the piece including its fittings (a pendant's loop, an earring's hook or post). */
function pieceBox(build: RingBuild | null) {
  const box = new THREE.Box3();
  if (!build) return box.set(new THREE.Vector3(-11, -11, -2), new THREE.Vector3(11, 11, 2));
  const add = (p: Float32Array) => {
    for (let i = 0; i < p.length; i += 3) {
      box.min.x = Math.min(box.min.x, p[i]); box.max.x = Math.max(box.max.x, p[i]);
      box.min.y = Math.min(box.min.y, p[i + 1]); box.max.y = Math.max(box.max.y, p[i + 1]);
      box.min.z = Math.min(box.min.z, p[i + 2]); box.max.z = Math.max(box.max.z, p[i + 2]);
    }
  };
  add(build.positions);
  build.extras.forEach((x) => add(x.positions));
  return box;
}
/** Half the size of the piece in its main plane, mm. A ring is about 11, a bangle about 37, a stud 4. */
function pieceRadius(build: RingBuild | null) {
  const b = pieceBox(build);
  return Math.max(b.max.x - b.min.x, b.max.y - b.min.y) / 2;
}
/** How much bigger than a ring the piece is: scales the camera distance, floor and shadow. */
const frameScale = (r: number) => Math.max(0.5, r / 11);

/**
 * Pull the camera in or out when the piece's size changes a lot (opening a bracelet after a
 * ring, or a stud after a pendant), keeping the direction the user is looking from, and aim
 * at the middle of the piece (a pendant's loop makes it taller above the centre).
 */
function AutoFrame() {
  const build = useRuntime((s) => s.build);
  const projectId = useStore((s) => s.projectId);
  const kind = useStore((s) => s.design.kind ?? "ring");
  const { camera, controls } = useThree();
  const framed = useRef<{ r: number; id: string | null; kind: string; cy: number } | null>(null);
  useEffect(() => {
    if (!build) return;
    const box = pieceBox(build);
    const r = pieceRadius(build);
    const c = box.getCenter(new THREE.Vector3());
    const f = framed.current;
    const changed = !f || f.id !== projectId || f.kind !== kind || r / f.r > 1.3 || f.r / r > 1.3 || Math.abs(c.y - f.cy) > r * 0.25;
    if (!changed) return;
    framed.current = { r, id: projectId, kind, cy: c.y };
    if (!f && kind === "ring" && r > 8 && r < 15) return; // a ring on first load: keep the default view
    const ctl = controls as unknown as { target: THREE.Vector3; update(): void } | null;
    const target = ctl?.target ?? new THREE.Vector3();
    const dir = camera.position.clone().sub(target);
    if (dir.lengthSq() < 1e-6) dir.set(0.55, 0.26, 0.8);
    const dist = 6.2 * Math.max(r, 4.5) * (isMobileDevice ? 1.2 : 1);
    target.set(0, c.y, 0);
    camera.position.copy(dir.normalize().multiplyScalar(dist).add(target));
    ctl?.update();
  }, [build, projectId, kind, camera, controls]);
  return null;
}

function Floor() {
  const build = useRuntime((s) => s.build);
  const envId = useStore((s) => s.ui.envId);
  const env = ENVS.find((e) => e.id === envId) ?? ENVS[0];
  const y = useMemo(() => {
    if (!build) return -12;
    return pieceBox(build).min.y - 0.02;
  }, [build]);
  const k = useMemo(() => frameScale(pieceRadius(build)), [build]);
  const sweep = useMemo(() => sweepGeometry(), []);
  useEffect(() => () => sweep.dispose(), [sweep]);
  const sweepRef = useRef<THREE.Mesh>(null);
  const floorMat = useRef<THREE.MeshStandardMaterial>(null);
  const shadowRef = useRef<THREE.Group>(null);
  // keep the curved back wall behind the piece as the camera orbits, so there's never a horizon
  useFrame(({ camera }) => {
    if (sweepRef.current) sweepRef.current.rotation.y = sweepRotation(camera.position);
    // orbiting under the piece: fade the floor out as the camera nears its level, so from
    // below there's nothing between the camera and the underside of the piece
    const f = THREE.MathUtils.smoothstep(camera.position.y - y, 0, 2.5 * k);
    const m = floorMat.current;
    if (m) {
      m.opacity = f;
      m.transparent = f < 0.999;
      m.depthWrite = f >= 0.999;
    }
    if (sweepRef.current) sweepRef.current.visible = f > 0.001;
    if (shadowRef.current) shadowRef.current.visible = f > 0.6;
  });
  return (
    <group position={[0, y, 0]}>
      <mesh ref={sweepRef} geometry={sweep} receiveShadow scale={Math.max(1, k)}>
        <meshStandardMaterial ref={floorMat} color={env.floor} roughness={0.92} metalness={0} side={THREE.DoubleSide} />
      </mesh>
      <group ref={shadowRef}>
        <ContactShadows position={[0, 0.02, 0]} scale={60 * k} far={20 * k} blur={2.2} opacity={0.65} resolution={isMobileDevice ? 256 : 512} frames={Infinity} />
      </group>
    </group>
  );
}

function RuntimeBridge() {
  const { gl, scene, camera, setDpr } = useThree();
  const dpr = useThree((s) => s.viewport.dpr);
  useEffect(() => {
    useRuntime.getState().set({ gl, scene, camera, setDpr, dpr });
  }, [gl, scene, camera, setDpr, dpr]);
  const frames = useRef({ n: 0, t: performance.now() });
  useFrame(() => {
    const f = frames.current;
    f.n++;
    const now = performance.now();
    if (now - f.t > 1000) {
      useRuntime.getState().set({ fps: Math.round((f.n * 1000) / (now - f.t)) });
      f.n = 0;
      f.t = now;
    }
  });
  return null;
}

/** On phones, shift and zoom the rendered view so the ring stays visible above the bottom sheet. */
function SheetFraming() {
  const sheet = useStore((s) => s.ui.sheet);
  const { camera, size } = useThree();
  const cur = useRef({ off: 0, zoom: 1 });
  useFrame(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const mobile = window.innerWidth <= 820;
    const sheetEl = document.querySelector(".sidepanel") as HTMLElement | null;
    const sheetPx = mobile && sheet !== "closed" && sheetEl ? Math.min(sheetEl.getBoundingClientRect().height, size.height * 0.8) : 0;
    const visible = Math.max(80, size.height - sheetPx);
    const tOff = sheetPx / 2;
    const tZoom = sheetPx ? Math.max(0.3, (visible / size.height) * 1.08) : 1;
    const c = cur.current;
    if (Math.abs(c.off - tOff) < 0.3 && Math.abs(c.zoom - tZoom) < 0.002) {
      if (c.off === tOff && c.zoom === tZoom) return;
      c.off = tOff;
      c.zoom = tZoom;
    } else {
      c.off += (tOff - c.off) * 0.2;
      c.zoom += (tZoom - c.zoom) * 0.2;
    }
    cam.zoom = c.zoom;
    if (c.off < 0.5) cam.clearViewOffset();
    else cam.setViewOffset(size.width, size.height, 0, c.off, size.width, size.height);
    cam.updateProjectionMatrix();
  });
  return null;
}

function Effects() {
  const sparkle = useStore((s) => s.ui.sparkle);
  return (
    <EffectComposer multisampling={isMobileDevice ? 0 : 4}>
      <Bloom mipmapBlur luminanceThreshold={0.95} luminanceSmoothing={0.2} intensity={0.55 * sparkle} radius={0.55} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

export function Viewer() {
  const autoRotate = useStore((s) => s.ui.autoRotate);
  const quality = useStore((s) => s.ui.quality);
  const [low] = useState(() => quality === "low" || (quality === "auto" && isMobileDevice && window.devicePixelRatio > 2.5));
  const wrapRef = useRef<HTMLDivElement>(null);
  return (
    <div className="viewer" ref={wrapRef}>
      <Canvas
        dpr={isMobileDevice ? [1, 1.75] : [1, 2]}
        camera={{ position: isMobileDevice ? [44, 20, 66] : [36, 17, 54], fov: 30, near: 0.5, far: 5000 }}
        gl={{ antialias: !isMobileDevice, preserveDrawingBuffer: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
        }}
      >
        <RuntimeBridge />
        <SheetFraming />
        <StudioEnvironment />
        <Suspense fallback={null}>
          <RingModel />
          <Stones />
          <PreviewStones />
          <SnapGuideLines />
        </Suspense>
        <Floor />
        <AutoFrame />
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={8} maxDistance={700} autoRotate={autoRotate} autoRotateSpeed={1.2} />
        <Interaction container={wrapRef} />
        {!low && <Effects />}
      </Canvas>
    </div>
  );
}
