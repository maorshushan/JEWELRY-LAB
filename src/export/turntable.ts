// A 360° turntable of the piece, for sharing: the live view turned a full circle one step at a
// time (so every frame is sharp and evenly spaced, however fast the device draws), then encoded
// as an MP4 video (WebCodecs, or WebM where that's missing) or a looping GIF.
import { useRuntime, moveCamera } from "../runtime";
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

/** Turn the camera through `count` even steps, handing each frame (a square canvas) to `use`. */
async function turn(size: number, count: number, use: (c: HTMLCanvasElement, k: number) => Promise<void> | void, onProgress?: (f: number) => void) {
  const rt = useRuntime.getState();
  const gl = rt.gl;
  if (!gl) throw new Error("The 3D view isn't ready yet.");
  const st = useStore.getState();
  const prev = { selected: st.selectedStone, autoRotate: st.ui.autoRotate, cam: rt.camState };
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
    for (let k = 0; k < count; k++) {
      moveCamera({ az: az0 + (360 * k) / count, instant: true });
      await nextFrame();
      await nextFrame();
      const src = gl.domElement;
      // the middle square of the view
      const side = Math.min(src.width, src.height);
      c.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, size, size);
      await use(frame, k);
      onProgress?.((k + 1) / count);
    }
  } finally {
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
  // one palette for the whole loop, from a sample of frames, so colours don't flicker
  const sample = new Uint8ClampedArray(o.size * o.size * 4);
  const pick = [0, 12, 24, 36];
  const rows = Math.floor(o.size / pick.length);
  pick.forEach((fi, n) => sample.set(frames[fi].subarray(n * rows * o.size * 4, (n + 1) * rows * o.size * 4), n * rows * o.size * 4));
  const palette = quantize(sample, 256);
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
