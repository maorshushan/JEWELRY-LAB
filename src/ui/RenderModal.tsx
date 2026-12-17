import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { useStore, isMobileDevice } from "../store";
import { useRuntime } from "../runtime";
import { outputSize, startRender, type RenderJob, type RenderOptions, type RenderProgress } from "../render/pathRender";
import { UI } from "./icons";

const SIZES = [
  { px: 1600, label: "1600 px" },
  { px: 2400, label: "2400 px" },
  { px: 3600, label: "3600 px" },
].filter((s) => !isMobileDevice || s.px <= 2400);

const QUALITY = [
  { samples: 64, label: "Draft", note: "seconds" },
  { samples: 300, label: "Good", note: "about a minute" },
  { samples: 1200, label: "Best", note: "several minutes" },
];

const FRAMES: { id: RenderOptions["frame"]; label: string }[] = [
  { id: "view", label: "As on screen" },
  { id: "square", label: "Square" },
  { id: "portrait", label: "Portrait 4:5" },
  { id: "landscape", label: "Landscape 3:2" },
];

const PREF = "jl.render";
function loadPrefs(): RenderOptions {
  const d: RenderOptions = { longSide: isMobileDevice ? 1600 : 2400, samples: 300, frame: "view", dof: "subtle", background: "studio" };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(PREF) || "{}") };
  } catch {
    return d;
  }
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  return m ? `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}` : `${s.toFixed(0)} s`;
}

/** Path-traced studio render of the current view, with progressive refinement and PNG download. */
export function RenderModal({ onClose }: { onClose: () => void }) {
  const [opts, setOpts] = useState<RenderOptions>(loadPrefs);
  const [progress, setProgress] = useState<RenderProgress | null>(null);
  const [error, setError] = useState("");
  const [run, setRun] = useState(0);
  const host = useRef<HTMLDivElement>(null);
  const job = useRef<RenderJob | null>(null);
  const [view] = useState(() => {
    const cam = (useRuntime.getState().camera as THREE.PerspectiveCamera).clone();
    const gl = useRuntime.getState().gl!;
    return { camera: cam, target: new THREE.Vector3(0, 0, 0), aspect: gl.domElement.clientWidth / Math.max(1, gl.domElement.clientHeight) };
  });
  const size = outputSize(opts, view.aspect);
  const set = (p: Partial<RenderOptions>) => setOpts((o) => ({ ...o, ...p }));

  useEffect(() => {
    localStorage.setItem(PREF, JSON.stringify(opts));
    const ctrl = new AbortController();
    const canvas = document.createElement("canvas"); // a fresh canvas per run: a released WebGL context can't be reused
    canvas.className = "render-canvas";
    host.current?.replaceChildren(canvas);
    setError("");
    setProgress(null);
    let latest = 0;
    const t = setTimeout(() => {
      startRender(canvas, useStore.getState().design, useStore.getState().ui.envId, view, opts, (p) => {
        const now = performance.now();
        if (p.phase !== "done" && p.phase !== "building" && now - latest < 120) return; // keep React updates light
        latest = now;
        setProgress(p);
      }, ctrl.signal)
        .then((j) => {
          if (j) job.current = j;
        })
        .catch((e) => {
          console.error(e);
          if (!ctrl.signal.aborted) setError("This device couldn't run the renderer. Try a smaller size or Draft quality.");
        });
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
      job.current = null;
    };
  }, [opts, run, view]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const save = async () => {
    const blob = await job.current?.toBlob();
    if (!blob) return;
    const name = (useStore.getState().design.name || "ring").replace(/[^\w-]+/g, "_");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${name}_render_${size.width}x${size.height}.png`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  };

  const pct = progress ? Math.min(1, progress.samples / progress.target) : 0;
  const status = error
    ? error
    : !progress || progress.phase === "building"
      ? "Building the scene at full detail…"
      : progress.phase === "compiling"
        ? "Preparing the renderer…"
        : progress.phase === "done"
          ? `Done · ${progress.samples} samples · ${fmt(progress.seconds)}`
          : `Rendering · ${progress.samples} / ${progress.target} samples · ${fmt(progress.seconds)}`;

  return createPortal(
    <div className="jl-scrim">
      <div className="jl-modal render-modal" role="dialog" aria-modal="true" aria-label="Render">
        <div className="jl-modal__head">
          <h2 className="jl-modal__title">Render</h2>
          <button className="jl-btn jl-btn--ghost jl-btn--icon" aria-label="Close" onClick={onClose}>{UI.close()}</button>
        </div>
        <div className="render-layout">
          <div className={"render-stage" + (opts.background === "transparent" ? " render-stage--alpha" : "")}>
            <div className="render-host" ref={host} />
          </div>
          <div className="render-side">
            <p className="render-intro">Path-traced like a studio photo: light bounces between metal, stones and floor, and stones refract with their real index of refraction. The image sharpens as samples add up.</p>
            <Field label="Quality">
              <div className="jl-seg">
                {QUALITY.map((q) => (
                  <button key={q.samples} aria-pressed={opts.samples === q.samples} title={q.note} onClick={() => set({ samples: q.samples })}>{q.label}</button>
                ))}
              </div>
            </Field>
            <Field label="Size (long side)">
              <div className="jl-seg">
                {SIZES.map((s) => (
                  <button key={s.px} aria-pressed={opts.longSide === s.px} onClick={() => set({ longSide: s.px })}>{s.label}</button>
                ))}
              </div>
            </Field>
            <Field label="Frame">
              <select className="jl-select" value={opts.frame} onChange={(e) => set({ frame: e.target.value as RenderOptions["frame"] })}>
                {FRAMES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </Field>
            <Field label="Depth of field">
              <div className="jl-seg">
                {(["off", "subtle", "strong"] as const).map((d) => (
                  <button key={d} aria-pressed={opts.dof === d} onClick={() => set({ dof: d })}>{d[0].toUpperCase() + d.slice(1)}</button>
                ))}
              </div>
            </Field>
            <Field label="Background">
              <div className="jl-seg">
                <button aria-pressed={opts.background === "studio"} onClick={() => set({ background: "studio" })}>Studio</button>
                <button aria-pressed={opts.background === "transparent"} onClick={() => set({ background: "transparent" })}>Transparent</button>
              </div>
            </Field>
            <p className="render-note">Uses the camera angle, lighting and metal from the editor. {size.width} × {size.height} px.</p>
          </div>
        </div>
        <div className="jl-modal__foot render-foot">
          <div className="render-progress">
            <span className={"render-status" + (error ? " render-status--error" : "")} role="status">{status}</span>
            <span className="render-bar" aria-hidden="true"><span style={{ width: `${pct * 100}%` }} /></span>
          </div>
          <span className="render-actions">
            <button className="jl-btn jl-btn--ghost" onClick={() => setRun((r) => r + 1)}>{UI.rotate()} Restart</button>
            <button className="jl-btn jl-btn--primary" disabled={!progress || progress.samples < 1} onClick={save}>
              {UI.download()} {progress?.phase === "done" ? "Save PNG" : "Save now"}
            </button>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="jl-field">
      <span className="jl-label">{label}</span>
      {children}
    </div>
  );
}
