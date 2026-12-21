import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { FaceLandmarker, HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import type { Design } from "../types";
import { showGroup } from "../export/exporters";
import { kindOf } from "../data/kinds";
import { plateOf } from "../geometry/plate";

/**
 * Virtual try-on: the camera picture with the piece drawn on top, following a hand (rings and
 * bracelets) or a face (earrings). Tracking runs on the device with MediaPipe; no picture leaves it.
 */

export type TryOnMode = "finger" | "wrist" | "ears";

export const tryOnModeFor = (d: Design): TryOnMode | null => {
  const k = kindOf(d);
  if (k === "ring") return "finger";
  if (k === "bracelet") return "wrist";
  if (k === "earrings" || k === "hoops") return "ears";
  return null;
};

const MODELS = {
  hand: import.meta.env.BASE_URL + "models/hand_landmarker.task",
  face: import.meta.env.BASE_URL + "models/face_landmarker.task",
};

// approximate sizes, for the progress bar when the server doesn't say (compressed responses)
const SIZES = { wasm: 14_754_812, hand: 7_819_105, face: 3_758_596 };

/** Download a file, reporting bytes as they arrive. */
async function fetchBytes(url: string, expected: number, onBytes: (n: number, total: number) => void) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Couldn't download ${url.split("/").pop()} (${res.status})`);
  const len = Number(res.headers.get("content-length"));
  const total = !res.headers.get("content-encoding") && len > 0 ? len : expected;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onBytes(got, Math.max(total, got));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/** The tracking engine and model, downloaded once per visit (the service worker keeps them after). */
const files: Partial<Record<"hand" | "face", Promise<{ wasm: Uint8Array; model: Uint8Array }>>> = {};
let fileProgress: ((f: number) => void) | null = null;
function trackerFiles(kind: "hand" | "face") {
  return (files[kind] ??= (async () => {
    const got = { wasm: 0, model: 0 }, total = { wasm: SIZES.wasm, model: SIZES[kind] };
    const report = () => fileProgress?.((got.wasm + got.model) / (total.wasm + total.model));
    const [wasm, model] = await Promise.all([
      fetchBytes(wasmBinaryPath, SIZES.wasm, (n, t) => { got.wasm = n; total.wasm = t; report(); }),
      fetchBytes(MODELS[kind], SIZES[kind], (n, t) => { got.model = n; total.model = t; report(); }),
    ]);
    return { wasm, model };
  })().catch((e) => { delete files[kind]; throw e; }));
}

async function loadTracker(mode: TryOnMode, onProgress: (f: number) => void): Promise<HandLandmarker | FaceLandmarker> {
  const kind = mode === "ears" ? "face" : "hand";
  fileProgress = onProgress;
  const [vision, { wasm, model }] = await Promise.all([import("@mediapipe/tasks-vision"), trackerFiles(kind)]);
  fileProgress = null;
  onProgress(1);
  const wasmUrl = URL.createObjectURL(new Blob([wasm as BlobPart], { type: "application/wasm" }));
  const fileset = { wasmLoaderPath, wasmBinaryPath: wasmUrl };
  const make = async (delegate: "GPU" | "CPU") => {
    const baseOptions = { modelAssetBuffer: model, delegate };
    return mode === "ears"
      ? vision.FaceLandmarker.createFromOptions(fileset, { baseOptions, runningMode: "VIDEO", numFaces: 1 })
      : vision.HandLandmarker.createFromOptions(fileset, { baseOptions, runningMode: "VIDEO", numHands: 1 });
  };
  // some phones never finish setting up the GPU path: fall back to the CPU after a while
  const timeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);
  try {
    return await timeout(make("GPU"), 12000);
  } catch {
    return await make("CPU");
  } finally {
    setTimeout(() => URL.revokeObjectURL(wasmUrl), 30000);
  }
}

/** Smooth noisy positions a little, more when they barely move. */
class Smooth {
  private v: number[] | null = null;
  next(x: number[]) {
    if (!this.v) return (this.v = x.slice());
    const d = Math.hypot(...x.map((q, i) => q - this.v![i]));
    const k = Math.min(1, 0.25 + d * 0.02);
    this.v = this.v.map((q, i) => q + (x[i] - q) * k);
    return this.v;
  }
  reset() { this.v = null; }
}

export interface TryOn {
  stop(): void;
  setFacing(f: "user" | "environment"): Promise<void>;
  snapshot(): Promise<Blob | null>;
}

export async function startTryOn(
  host: HTMLDivElement,
  design: Design,
  mode: TryOnMode,
  onStatus: (s: string, progress?: number) => void,
): Promise<TryOn> {
  onStatus("Starting the camera…");
  // download the tracking files while the camera starts
  let loaded = 0;
  const loading = loadTracker(mode, (f) => { loaded = f; });
  const video = document.createElement("video");
  video.playsInline = true;
  video.muted = true;
  video.className = "tryon-video";
  const canvas = document.createElement("canvas");
  canvas.className = "tryon-canvas";
  host.append(video, canvas);

  let facing: "user" | "environment" = mode === "ears" ? "user" : "environment";
  let stream: MediaStream | null = null;
  const openCamera = async () => {
    stream?.getTracks().forEach((t) => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    video.srcObject = stream;
    await video.play();
    host.classList.toggle("mirrored", facing === "user");
  };
  let tracker: HandLandmarker | FaceLandmarker;
  try {
    await openCamera();
    // keep the bar moving until the tracker is ready
    const tick = setInterval(() => onStatus(loaded < 1 ? `Loading ${mode === "ears" ? "face" : "hand"} tracking… ${Math.round(loaded * 100)}%` : "Getting tracking ready…", loaded), 150);
    try {
      tracker = await loading;
    } finally {
      clearInterval(tick);
    }
  } catch (e) {
    (stream as MediaStream | null)?.getTracks().forEach((t: MediaStreamTrack) => t.stop());
    loading.then((t) => t.close(), () => {});
    video.remove();
    canvas.remove();
    throw e;
  }

  // three.js overlay: an orthographic camera in video pixels, y up
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const cam = new THREE.OrthographicCamera(0, 1, 0, -1, -5000, 5000);

  const piece = showGroup(design, "normal");
  const holder = new THREE.Group();
  holder.add(piece);
  // a hidden finger or wrist that hides the back of the band, as a real one would
  const s = design.shape;
  const occluderMat = new THREE.MeshBasicMaterial({ colorWrite: false });
  if (mode !== "ears") {
    const r = s.innerDiameter / 2;
    const occ = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.98, r * 0.98, Math.max(30, r * 6), 32), occluderMat);
    occ.rotation.x = Math.PI / 2; // along the band's axis (z)
    if ((s.oval ?? 1) > 1) occ.scale.set(1, 1, 1 / (s.oval ?? 1));
    occ.renderOrder = -1;
    holder.add(occ);
  }
  piece.renderOrder = 1;
  scene.add(holder);
  // earrings come as a pair: a mirrored twin for the other ear
  const twin = mode === "ears" ? holder.clone() : null;
  if (twin) {
    twin.children[0].scale.x = -1;
    scene.add(twin);
  }

  const isHook = mode === "ears" && kindOf(design) === "earrings" && plateOf(s).fitting === "hook";
  const isHoop = kindOf(design) === "hoops";
  const pieceH = kindOf(design) === "earrings" ? s.innerDiameter : s.innerDiameter + 2 * s.thickness;

  const smooth = [new Smooth(), new Smooth()];
  let raf = 0, lastTs = -1, seen = 0;
  let W = 0, H = 0;
  const resize = () => {
    const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
    if (vw === W && vh === H) return;
    W = vw;
    H = vh;
    renderer.setSize(W, H, false);
    cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H;
    cam.updateProjectionMatrix();
  };
  const P = (l: NormalizedLandmark) => new THREE.Vector3(l.x * W, -l.y * H, -l.z * W);

  /** Put `g` with its band axis (z) along `axis`, its top (y) towards `up`, `scale` px per mm. */
  const place = (g: THREE.Object3D, at: THREE.Vector3, axis: THREE.Vector3, up: THREE.Vector3, scale: number) => {
    const z = axis.clone().normalize();
    const y = up.clone().addScaledVector(z, -up.dot(z)).normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    g.matrixAutoUpdate = false;
    g.matrix.makeBasis(x, y, z).scale(new THREE.Vector3(scale, scale, scale)).setPosition(at);
    g.visible = true;
  };

  // Some phones pause the camera picture while the tracker is being set up, or end its track.
  // Nudge it back (and reopen the camera if needed) instead of waiting for a camera switch.
  let stalledSince = 0, reopening = false;
  const watchdog = () => {
    const ended = !stream || stream.getVideoTracks().every((t) => t.readyState === "ended");
    if (!video.paused && video.readyState >= 2 && !ended) { stalledSince = 0; return; }
    const now = performance.now();
    stalledSince ||= now;
    if (!ended) video.play().catch(() => {});
    if ((ended || now - stalledSince > 1500) && !reopening) {
      reopening = true;
      stalledSince = now;
      openCamera().catch(() => {}).finally(() => { reopening = false; });
    }
  };

  const frame = () => {
    raf = requestAnimationFrame(frame);
    watchdog();
    if (video.readyState < 2) { onStatus("Starting the camera…"); return; }
    resize();
    const ts = performance.now();
    if (ts <= lastTs) return;
    lastTs = ts;
    holder.visible = false;
    if (twin) twin.visible = false;
    if (mode === "ears") {
      const res = (tracker as FaceLandmarker).detectForVideo(video, ts);
      const f = res.faceLandmarks?.[0];
      if (f) {
        const top = P(f[10]), chin = P(f[152]), L = P(f[234]), R = P(f[454]), nose = P(f[1]);
        const faceW = Math.hypot(L.x - R.x, L.y - R.y);
        const down = chin.clone().sub(top).setZ(0).normalize();
        const scale = faceW / 140; // the face is about 140 mm across at the cheekbones
        const mid = L.clone().add(R).multiplyScalar(0.5);
        // yaw: how far the nose sits off the middle of the face
        const yaw = Math.asin(Math.max(-1, Math.min(1, ((nose.x - mid.x) / (faceW / 2)) * 0.9)));
        const side = new THREE.Vector3(R.x - L.x, R.y - L.y, 0).normalize();
        const lobeDrop = Math.hypot(chin.x - top.x, chin.y - top.y) * 0.1;
        const ears: [THREE.Vector3, number, THREE.Object3D][] = [[L, -1, holder], [R, 1, twin!]];
        for (const [e, sgn, g] of ears) {
          // a little below and behind the edge of the cheek, where the lobe is
          const lobe = e.clone().addScaledVector(down, lobeDrop).addScaledVector(side, sgn * faceW * 0.03);
          // the earring hangs from the piercing: its top (hook or hoop) at the lobe, a stud centred on it
          const hang = isHook ? pieceH / 2 + 2 : isHoop ? pieceH / 2 : 0;
          const at = lobe.clone().addScaledVector(down, hang * scale);
          const turned = new THREE.Vector3(Math.sin(yaw + sgn * (isHoop ? 1.2 : 0.35)), 0, Math.cos(yaw + sgn * (isHoop ? 1.2 : 0.35)));
          // the band axis of a plate points out of its face (z); its top is "up" (against `down`)
          const up = down.clone().negate();
          const axis = new THREE.Vector3().crossVectors(new THREE.Vector3().crossVectors(up, turned), up).normalize();
          const p = smooth[sgn < 0 ? 0 : 1].next([at.x, at.y, at.z, axis.x, axis.y, axis.z, up.x, up.y]);
          place(g, new THREE.Vector3(p[0], p[1], 0), new THREE.Vector3(p[3], p[4], p[5]), new THREE.Vector3(p[6], p[7], 0), scale);
          // an ear turned away from the camera hides its earring
          g.visible = sgn * yaw < 0.45;
        }
        seen++;
      }
    } else {
      const res = (tracker as HandLandmarker).detectForVideo(video, ts);
      const h = res.landmarks?.[0];
      if (h) {
        const p = h.map(P);
        // knuckle spacing gives the finger width; the palm width gives the wrist
        if (mode === "finger") {
          const a = p[13], b = p[14];
          const axis = b.clone().sub(a);
          const at = a.clone().addScaledVector(axis, 0.36);
          const fingerW = (a.distanceTo(p[9]) + a.distanceTo(p[17])) / 2 * 0.85;
          const scale = fingerW / s.innerDiameter;
          // the back of the hand faces the camera when the palm normal points away
          const palm = new THREE.Vector3().crossVectors(p[5].clone().sub(p[0]), p[17].clone().sub(p[0]));
          // MediaPipe names hands as if the picture were mirrored; camera frames are not, so swap
          const right = res.handedness?.[0]?.[0]?.categoryName === "Left";
          const back = right ? palm.z > 0 : palm.z < 0;
          const up = new THREE.Vector3(0, 0, back ? 1 : -1);
          const v = smooth[0].next([at.x, at.y, at.z, axis.x, axis.y, axis.z, scale, up.z]);
          place(holder, new THREE.Vector3(v[0], v[1], 0), new THREE.Vector3(v[3], v[4], v[5]), new THREE.Vector3(0, 0, Math.sign(v[7]) || 1), v[6]);
        } else {
          const axis = p[9].clone().sub(p[0]);
          const at = p[0].clone().addScaledVector(axis, -0.18);
          const wristW = p[5].distanceTo(p[17]) * 1.25;
          const scale = wristW / s.innerDiameter;
          const v = smooth[0].next([at.x, at.y, at.z, axis.x, axis.y, axis.z, scale]);
          place(holder, new THREE.Vector3(v[0], v[1], 0), new THREE.Vector3(v[3], v[4], v[5]), new THREE.Vector3(0, 0, 1), v[6]);
        }
        seen++;
      }
    }
    if (!holder.visible) smooth.forEach((q) => q.reset());
    onStatus(seen ? "" : mode === "ears" ? "Look at the camera: the earrings appear on your ears." : mode === "finger" ? "Show the back of your hand, fingers spread." : "Show your hand and wrist.");
    renderer.render(scene, cam);
  };
  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__tryon = { holder, cam, renderer, scene };
  frame();

  return {
    stop() {
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      tracker.close();
      renderer.dispose();
      pmrem.dispose();
      occluderMat.dispose();
      video.remove();
      canvas.remove();
    },
    async setFacing(f) {
      facing = f;
      smooth.forEach((q) => q.reset());
      await openCamera();
    },
    async snapshot() {
      // the camera picture and the piece together, mirrored like the preview
      const out = document.createElement("canvas");
      out.width = W;
      out.height = H;
      const c = out.getContext("2d")!;
      if (facing === "user") { c.translate(W, 0); c.scale(-1, 1); }
      c.drawImage(video, 0, 0, W, H);
      c.drawImage(canvas, 0, 0, W, H);
      return new Promise((res) => out.toBlob(res, "image/jpeg", 0.92));
    },
  };
}
