// A 360° turntable of the piece, for sharing: the live view turned a full circle one step at a
// time (so every frame is sharp and evenly spaced, however fast the device draws), then encoded
// as an MP4 video (WebCodecs, or WebM where that's missing) or a looping GIF.
import * as THREE from "three";
import { useRuntime, moveCamera, stoneMeshes } from "../runtime";
import { useStore } from "../store";

export type TurntableFormat = "mp4" | "gif";
export interface TurntableOptions {
  format: TurntableFormat;
  /** output width and height in pixels (square) */
  size: number;
  /** seconds per turn (video); a GIF always loops one turn */
  seconds: number;
  onProgress?: (f: number) => void;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** The piece's bounding sphere in world space: the band and its parts, and the stones. */
function pieceSphere() {
  const rt = useRuntime.getState();
  const box = new THREE.Box3();
  const body = rt.ringMesh?.parent ?? rt.ringMesh;
  if (body) box.expandByObject(body);
  for (const s of stoneMeshes) if (s.visible) box.expandByObject(s);
  if (box.isEmpty()) return null;
  return box.getBoundingSphere(new THREE.Sphere());
}

/**
 * The square of the canvas the piece fills, in canvas pixels. The view isn't always centred on the
 * piece: on a phone it is shifted and shrunk to sit above the open panel, and it can be panned.
 * The size is the piece's bounding sphere, which doesn't change as it turns, so the frame stays
 * steady; only the centre follows the piece.
 */
function cropOf(sphere: THREE.Sphere, camera: THREE.Camera, W: number, H: number) {
  camera.updateMatrixWorld();
  const toPx = (v: THREE.Vector3) => {
    const p = v.clone().project(camera);
    return [((p.x + 1) / 2) * W, ((1 - p.y) / 2) * H];
  };
  const [cx, cy] = toPx(sphere.center);
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  const [ex, ey] = toPx(sphere.center.clone().addScaledVector(right, sphere.radius));
  const rPx = Math.hypot(ex - cx, ey - cy);
  const side = Math.min(W, H, Math.max(16, rPx * 2 * 1.12));
  return {
    side,
    x: THREE.MathUtils.clamp(cx - side / 2, 0, W - side),
    y: THREE.MathUtils.clamp(cy - side / 2, 0, H - side),
  };
}

/** Turn the camera through `count` even steps, handing each frame (a square canvas) to `use`. */
async function turn(size: number, count: number, use: (c: HTMLCanvasElement, k: number) => Promise<void> | void, onProgress?: (f: number) => void) {
  const rt = useRuntime.getState();
  const gl = rt.gl, camera = rt.camera;
  if (!gl || !camera) throw new Error("The 3D view isn't ready yet.");
  const st = useStore.getState();
  const prev = { selected: st.selectedStone, autoRotate: st.ui.autoRotate, cam: rt.camState, dpr: rt.dpr };
  const az0 = prev.cam?.az ?? 0;
  const frame = document.createElement("canvas");
  frame.width = frame.height = size;
  const c = frame.getContext("2d", { willReadFrequently: true })!;
  st.select(null);
  st.setUI({ photo: true, autoRotate: false });
  try {
    // let the finer mesh build and the camera settle
    for (let i = 0; i < 4; i++) await nextFrame();
    await new Promise((r) => setTimeout(r, 250));
    const sphere = pieceSphere();
    // draw the view finer for the recording if the piece covers fewer pixels than the video has
    if (sphere && rt.setDpr) {
      const first = cropOf(sphere, camera, gl.domElement.width, gl.domElement.height);
      const ctx = gl.getContext();
      const maxSide = Math.min(ctx.getParameter(ctx.MAX_TEXTURE_SIZE), ctx.getParameter(ctx.MAX_RENDERBUFFER_SIZE), 4096);
      const want = Math.min(prev.dpr * (size / first.side), maxSide / Math.max(gl.domElement.clientWidth, gl.domElement.clientHeight), 4);
      if (want > prev.dpr * 1.05) {
        rt.setDpr(want);
        for (let i = 0; i < 4; i++) await nextFrame();
      }
    }
    for (let k = 0; k < count; k++) {
      moveCamera({ az: az0 + (360 * k) / count, instant: true });
      await nextFrame();
      await nextFrame();
      const src = gl.domElement;
      const r = sphere ? cropOf(sphere, camera, src.width, src.height) : (() => {
        const side = Math.min(src.width, src.height);
        return { side, x: (src.width - side) / 2, y: (src.height - side) / 2 };
      })();
      c.drawImage(src, r.x, r.y, r.side, r.side, 0, 0, size, size);
      await use(frame, k);
      onProgress?.((k + 1) / count);
    }
  } finally {
    if (useRuntime.getState().dpr !== prev.dpr) rt.setDpr?.(prev.dpr);
    moveCamera({ az: az0, instant: true });
    useStore.getState().setUI({ photo: false, autoRotate: prev.autoRotate });
    if (prev.selected) useStore.getState().select(prev.selected);
  }
}

async function recordMp4(o: TurntableOptions, fps: number) {
  const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
  const size = o.size - (o.size % 2);
  const config: VideoEncoderConfig = { codec: "avc1.640028", width: size, height: size, bitrate: size >= 1000 ? 8_000_000 : 4_000_000, framerate: fps };
  const ok = await VideoEncoder.isConfigSupported(config).then((r) => !!r.supported, () => false);
  if (!ok) return null;
  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: "avc", width: size, height: size }, fastStart: "in-memory" });
  let failure: Error | null = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e as Error; } });
  enc.configure(config);
  const count = Math.round(o.seconds * fps);
  await turn(size, count, async (cv, k) => {
    const vf = new VideoFrame(cv, { timestamp: Math.round((k * 1e6) / fps), duration: Math.round(1e6 / fps) });
    enc.encode(vf, { keyFrame: k % (fps * 2) === 0 });
    vf.close();
    // don't let the encoder's queue grow without bound on slow devices
    while (enc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
  }, o.onProgress);
  await enc.flush();
  enc.close();
  if (failure) throw failure;
  muxer.finalize();
  return new Blob([muxer.target.buffer], { type: "video/mp4" });
}

async function recordWebm(o: TurntableOptions, fps: number) {
  // without WebCodecs: record a canvas stream, pushing one frame per step at the video's pace
  const out = document.createElement("canvas");
  out.width = out.height = o.size;
  const ctx = out.getContext("2d")!;
  const stream = out.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
  if (!type) throw new Error("This browser can't record video. Try the GIF.");
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  rec.start();
  let last = performance.now();
  await turn(o.size, Math.round(o.seconds * fps), async (cv) => {
    ctx.drawImage(cv, 0, 0);
    track.requestFrame?.();
    const wait = 1000 / fps - (performance.now() - last);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = performance.now();
  }, o.onProgress);
  rec.stop();
  await done;
  return { blob: new Blob(chunks, { type: type.split(";")[0] }), ext: type.includes("mp4") ? "mp4" : "webm" };
}

async function recordGif(o: TurntableOptions) {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const count = 48; // one turn, played at about 3 seconds
  const frames: Uint8ClampedArray[] = [];
  await turn(o.size, count, (cv) => void frames.push(cv.getContext("2d")!.getImageData(0, 0, o.size, o.size).data), (f) => o.onProgress?.(f * 0.8));
  // one palette for the whole loop, so colours don't flicker, sampled from every
  // frame: the backdrop's shade changes as the piece turns, and a palette built
  // from a few frames leaves visible steps in the others
  const px = o.size * o.size;
  const step = 3;
  const per = Math.ceil(px / step);
  const sample = new Uint8ClampedArray(per * frames.length * 4);
  let w = 0;
  frames.forEach((f, fi) => {
    for (let i = (fi % step); i < px; i += step, w += 4) sample.set(f.subarray(i * 4, i * 4 + 4), w);
  });
  const palette = quantize(sample.subarray(0, w), 256);
  // a light fixed (ordered) dither hides the steps between palette shades in the
  // smooth backdrop; being the same pattern every frame, it doesn't shimmer
  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((b) => (b / 16 - 0.47) * 9);
  for (const f of frames)
    for (let y = 0, i = 0; y < o.size; y++)
      for (let x = 0; x < o.size; x++, i += 4) {
        const d = bayer[(x & 3) + (y & 3) * 4];
        f[i] += d; f[i + 1] += d; f[i + 2] += d;
      }
  const gif = GIFEncoder();
  for (let k = 0; k < frames.length; k++) {
    gif.writeFrame(applyPalette(frames[k], palette), o.size, o.size, { palette: k === 0 ? palette : undefined, delay: 60, repeat: 0 });
    o.onProgress?.(0.8 + (0.2 * (k + 1)) / frames.length);
    if (k % 6 === 5) await new Promise((r) => setTimeout(r, 0));
  }
  gif.finish();
  return new Blob([gif.bytes() as BlobPart], { type: "image/gif" });
}

/** Record a full turn of the piece and download it. */
export async function recordTurntable(name: string, o: TurntableOptions) {
  const base = (name || "piece").replace(/[^\w-]+/g, "_").toLowerCase() + "_360";
  if (o.format === "gif") {
    save(await recordGif(o), base + ".gif");
    return "gif";
  }
  const fps = 30;
  const mp4 = typeof VideoEncoder !== "undefined" ? await recordMp4(o, fps) : null;
  if (mp4) {
    save(mp4, base + ".mp4");
    return "mp4";
  }
  const { blob, ext } = await recordWebm(o, fps);
  save(blob, base + "." + ext);
  return ext;
}
