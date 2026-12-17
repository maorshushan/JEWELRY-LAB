import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";
import { isMobileDevice, useStore } from "../store";
import { ENVS, useRuntime } from "../runtime";
import { RingModel } from "./RingModel";
import { Stones } from "./Stones";
import { Interaction } from "./Interaction";

/* eslint-disable @typescript-eslint/no-explicit-any */
(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const hdrCache = new Map<string, Promise<THREE.DataTexture>>();
/** Preview hosts that can't serve .hdr get a base64 text copy instead. */
async function loadHDRBase64(url: string) {
  const text = await (await fetch(url + ".b64.txt")).text();
  const bin = atob(text.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const loader = new HDRLoader();
  const d = loader.parse(bytes.buffer) as any;
  const tex = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

function loadHDR(url: string) {
  let p = hdrCache.get(url);
  if (!p) {
    p = import.meta.env.VITE_HDR_B64
      ? loadHDRBase64(url)
      : (new HDRLoader().loadAsync(url) as Promise<THREE.DataTexture>);
    hdrCache.set(url, p);
  }
  return p;
}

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

function Floor() {
  const build = useRuntime((s) => s.build);
  const envId = useStore((s) => s.ui.envId);
  const env = ENVS.find((e) => e.id === envId) ?? ENVS[0];
  const y = useMemo(() => {
    if (!build) return -12;
    let min = Infinity;
    const p = build.positions;
    for (let i = 1; i < p.length; i += 3) if (p[i] < min) min = p[i];
    return min - 0.02;
  }, [build]);
  return (
    <group position={[0, y, 0]}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[220, 64]} />
        <meshStandardMaterial color={env.floor} roughness={0.92} metalness={0} />
      </mesh>
      <ContactShadows position={[0, 0.02, 0]} scale={60} far={20} blur={2.2} opacity={0.65} resolution={isMobileDevice ? 256 : 512} frames={Infinity} />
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
        camera={{ position: isMobileDevice ? [44, 20, 66] : [36, 17, 54], fov: 30, near: 0.5, far: 1000 }}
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
        </Suspense>
        <Floor />
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={14} maxDistance={160} autoRotate={autoRotate} autoRotateSpeed={1.2} target={[0, 0, 0]} />
        <Interaction container={wrapRef} />
        {!low && <Effects />}
      </Canvas>
    </div>
  );
}
