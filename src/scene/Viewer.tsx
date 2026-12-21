import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { Bloom, EffectComposer, ToneMapping } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { RingBuild } from "../geometry/ring";
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from "three-mesh-bvh";
import { isMobileDevice, useStore } from "../store";
import { envOf, envRotationOf, exposureOf, lensFov, useRuntime } from "../runtime";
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
  const lightTurn = useStore((s) => s.ui.lightTurn);
  const brightness = useStore((s) => s.ui.brightness);
  const { gl, scene } = useThree();
  const env = envOf(envId);
  const [loaded, setLoaded] = useState<THREE.Texture | null>(null);
  useEffect(() => {
    let cancelled = false;
    let rt: THREE.WebGLCubeRenderTarget | null = null;
    loadHDR(import.meta.env.BASE_URL + env.file).then((tex) => {
      if (cancelled) return;
      tex.mapping = THREE.EquirectangularReflectionMapping;
      scene.environment = tex;
      rt = new THREE.WebGLCubeRenderTarget(isMobileDevice ? 256 : 512, { type: THREE.HalfFloatType });
      rt.fromEquirectangularTexture(gl, tex);
      useRuntime.getState().set({ envCube: rt.texture });
      setLoaded(tex);
    });
    return () => {
      cancelled = true;
      if (rt) setTimeout(() => rt?.dispose(), 500);
    };
  }, [env, gl, scene]);
  // turning the lights and the brightness don't reload anything
  useEffect(() => {
    const l = { envId, lightTurn, brightness };
    const rot = envRotationOf(l);
    scene.environmentRotation.set(0, rot, 0);
    gl.toneMappingExposure = exposureOf(l);
    useRuntime.getState().set({ envRotation: rot });
  }, [envId, lightTurn, brightness, loaded, gl, scene]);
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
/** Camera distance that frames a piece of radius r with a given vertical field of view. */
export function fitDistance(r: number, fov: number) {
  const k = Math.tan((15 * Math.PI) / 180) / Math.tan((fov * Math.PI) / 360); // tuned at 30°
  return 6.2 * Math.max(r, 4.5) * (isMobileDevice ? 1.2 : 1) * k;
}

const D2R = Math.PI / 180;
/**
 * Moves the camera when the Studio panel asks (views, orbit and height sliders, zoom, lens),
 * and reports where it is so the sliders follow when the view is dragged.
 */
/**
 * Two-finger twist on a touch screen turns the piece around (the orbit's azimuth), on top of the
 * usual pinch to zoom and two-finger pan.
 */
function TwistRotate() {
  const { camera, controls, gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    let last: number | null = null;
    const angle = (e: TouchEvent) => Math.atan2(e.touches[1].clientY - e.touches[0].clientY, e.touches[1].clientX - e.touches[0].clientX);
    const start = (e: TouchEvent) => { last = e.touches.length === 2 ? angle(e) : null; };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || last === null) return;
      const a = angle(e);
      let d = a - last;
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      last = a;
      const ctl = controls as unknown as { target: THREE.Vector3; update(): void } | null;
      if (!ctl || Math.abs(d) > 0.5) return;
      const off = camera.position.clone().sub(ctl.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), -d);
      camera.position.copy(ctl.target).add(off);
      ctl.update();
    };
    const end = (e: TouchEvent) => { if (e.touches.length < 2) last = null; };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: true });
    el.addEventListener("touchend", end, { passive: true });
    el.addEventListener("touchcancel", end, { passive: true });
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
    };
  }, [camera, controls, gl]);
  return null;
}

function CameraRig() {
  const { camera, controls } = useThree();
  const cmd = useRuntime((s) => s.camCmd);
  const lens = useStore((s) => s.ui.lens);
  const anim = useRef<{ from: number[]; to: number[]; t0: number; ms: number } | null>(null);
  const ctl = controls as unknown as { target: THREE.Vector3; update(): void; addEventListener(t: string, f: () => void): void; removeEventListener(t: string, f: () => void): void } | null;
  const cam = camera as THREE.PerspectiveCamera;
  const current = () => {
    const t = ctl?.target ?? new THREE.Vector3();
    const d = cam.position.clone().sub(t);
    const dist = d.length();
    return [Math.atan2(d.x, d.z) / D2R, Math.asin(THREE.MathUtils.clamp(d.y / dist, -1, 1)) / D2R, dist];
  };
  const place = ([az, el, dist]: number[]) => {
    const t = ctl?.target ?? new THREE.Vector3();
    const ce = Math.cos(el * D2R);
    cam.position.set(t.x + dist * ce * Math.sin(az * D2R), t.y + dist * Math.sin(el * D2R), t.z + dist * ce * Math.cos(az * D2R));
    cam.lookAt(t);
    ctl?.update();
  };
  const fitNow = () => fitDistance(pieceRadius(useRuntime.getState().build), cam.fov);
  // lens: change the field of view and move back or in so the piece stays the same size
  useEffect(() => {
    const fov = lensFov(lens);
    if (Math.abs(cam.fov - fov) < 0.01) return;
    const k = Math.tan((cam.fov * D2R) / 2) / Math.tan((fov * D2R) / 2);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    const [az, el, dist] = current();
    place([az, el, dist * k]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lens, cam, ctl]);
  useEffect(() => {
    if (!cmd) return;
    const from = current();
    const to = [cmd.az ?? from[0], cmd.el ?? from[1], cmd.fit ? fitNow() : cmd.dist ?? from[2]];
    // the short way round
    to[0] = from[0] + ((((to[0] - from[0]) % 360) + 540) % 360) - 180;
    to[1] = THREE.MathUtils.clamp(to[1], -89, 89);
    if (cmd.instant) {
      anim.current = null;
      place(to);
    } else anim.current = { from, to, t0: performance.now(), ms: 650 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmd]);
  useFrame(() => {
    const a = anim.current;
    if (!a) return;
    const t = Math.min(1, (performance.now() - a.t0) / a.ms);
    const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    place(a.from.map((f, i) => f + (a.to[i] - f) * e));
    if (t >= 1) anim.current = null;
  });
  // report the camera a few times a second while it moves
  useEffect(() => {
    if (!ctl) return;
    let last = 0, timer = 0;
    const report = () => {
      const [az, el, dist] = current();
      useRuntime.getState().set({ camState: { az, el, dist, fit: fitNow() } });
    };
    const onChange = () => {
      const now = performance.now();
      clearTimeout(timer);
      if (now - last > 120) {
        last = now;
        report();
      } else timer = window.setTimeout(report, 130);
    };
    ctl.addEventListener("change", onChange);
    report();
    return () => {
      clearTimeout(timer);
      ctl.removeEventListener("change", onChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl]);
  return null;
}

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
    const dist = fitDistance(r, (camera as THREE.PerspectiveCamera).fov);
    target.set(0, c.y, 0);
    camera.position.copy(dir.normalize().multiplyScalar(dist).add(target));
    ctl?.update();
  }, [build, projectId, kind, camera, controls]);
  return null;
}

function Floor() {
  const build = useRuntime((s) => s.build);
  const envId = useStore((s) => s.ui.envId);
  const env = envOf(envId);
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
  // photos, videos and spec-sheet views frame the piece in the whole view, not above the panel
  const photo = useStore((s) => s.ui.photo);
  const { camera, size } = useThree();
  const cur = useRef({ off: 0, zoom: 1 });
  useFrame(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const mobile = window.innerWidth <= 820;
    const sheetEl = document.querySelector(".sidepanel") as HTMLElement | null;
    const sheetPx = !photo && mobile && sheet !== "closed" && sheetEl ? Math.min(sheetEl.getBoundingClientRect().height, size.height * 0.8) : 0;
    const visible = Math.max(80, size.height - sheetPx);
    const tOff = sheetPx / 2;
    const tZoom = sheetPx ? Math.max(0.3, (visible / size.height) * 1.08) : 1;
    const c = cur.current;
    if (photo) {
      c.off = tOff;
      c.zoom = tZoom;
    } else if (Math.abs(c.off - tOff) < 0.3 && Math.abs(c.zoom - tZoom) < 0.002) {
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
        camera={{ position: isMobileDevice ? [44, 20, 66] : [36, 17, 54], fov: lensFov(useStore.getState().ui.lens), near: 0.5, far: 5000 }}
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
        <CameraRig />
        <TwistRotate />
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} minDistance={8} maxDistance={700} autoRotate={autoRotate} autoRotateSpeed={1.2} />
        <Interaction container={wrapRef} />
        {!low && <Effects />}
      </Canvas>
    </div>
  );
}
