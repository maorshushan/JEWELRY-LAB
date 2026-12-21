import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useStore } from "../store";
import { UI } from "../ui/icons";
import { usdzBlob } from "../export/exporters";
import { isIOS, quickLookLink, startRoomAR, webXRSupported } from "./room";
import { startTryOn, tryOnModeFor, type TryOn, type TryOnMode } from "./tryon";

const TRY_LABEL: Record<TryOnMode, string> = { finger: "Try it on your finger", wrist: "Try it on your wrist", ears: "Try them on" };

/** AR: place the piece in the room, or try it on with the camera. */
export function ARModal({ onClose }: { onClose: () => void }) {
  const design = useStore((s) => s.design);
  const mode = tryOnModeFor(design);
  const [xr, setXR] = useState<boolean | null>(null);
  const [zoom, setZoom] = useState(1);
  const [usdz, setUsdz] = useState<string | null>(null);
  const [room, setRoom] = useState(false);
  const [trying, setTrying] = useState(false);
  const [status, setStatus] = useState("");
  const ios = isIOS();
  const overlay = useRef<HTMLDivElement>(null);
  const session = useRef<{ end(): void } | null>(null);

  useEffect(() => { webXRSupported().then(setXR); }, []);
  // AR Quick Look needs a ready file behind a real link, so make it up front on Apple devices
  useEffect(() => {
    if (!ios) return;
    setUsdz(null);
    let url: string | null = null, live = true;
    usdzBlob(design, zoom).then((b) => {
      if (!live) return;
      url = URL.createObjectURL(b);
      setUsdz(url);
    }).catch(() => setStatus("Couldn't prepare the AR file."));
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [ios, design, zoom]);

  const openQuickLook = () => {
    if (!usdz) return;
    const a = quickLookLink(usdz);
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1000);
  };
  const openRoom = async () => {
    setRoom(true);
    setStatus("Starting AR…");
    try {
      session.current = await startRoomAR(design, overlay.current!, zoom, setStatus, () => { setRoom(false); session.current = null; });
    } catch (e) {
      setRoom(false);
      setStatus("AR couldn't start: " + (e as Error).message);
    }
  };

  if (trying && mode) return <TryOnView mode={mode} onClose={() => setTrying(false)} />;

  return createPortal(
    <div className="jl-scrim">
      <div className="jl-modal ar-modal" role="dialog" aria-modal="true" aria-label="AR">
        <div className="jl-modal__head">
          <h2 className="jl-modal__title">See it for real</h2>
          <button className="jl-btn jl-btn--ghost jl-btn--icon" aria-label="Close" onClick={onClose}>{UI.close()}</button>
        </div>
        <div className="jl-modal__body">
          {mode && (
            <section className="ar-option">
              <h3>{TRY_LABEL[mode]}</h3>
              <p className="hint">
                {mode === "ears" ? "Uses the front camera and follows your face, with an earring on each ear." : mode === "finger" ? "Point the camera at the back of your hand, fingers spread: the ring sits on your ring finger." : "Point the camera at your hand and wrist."}
                {" "}Tracking runs on this device; the picture never leaves it.
              </p>
              <button className="btn primary" onClick={() => setTrying(true)}>{TRY_LABEL[mode]}</button>
            </section>
          )}
          <section className="ar-option">
            <h3>See it in your room</h3>
            <p className="hint">Place it on a table or the floor at its real size, and walk around it.</p>
            <div className="jl-seg">
              <button aria-pressed={zoom === 1} onClick={() => setZoom(1)}>Real size</button>
              <button aria-pressed={zoom === 5} onClick={() => setZoom(5)}>5× bigger</button>
              <button aria-pressed={zoom === 20} onClick={() => setZoom(20)}>20× (sculpture)</button>
            </div>
            {ios ? (
              <button className="btn primary" disabled={!usdz} onClick={openQuickLook}>{usdz ? "Open in AR" : "Preparing…"}</button>
            ) : xr ? (
              <button className="btn primary" onClick={openRoom}>Start AR</button>
            ) : (
              <p className="hint">{xr === null ? "Checking this device…" : "Open this page on a phone to use it: Chrome on Android, or Safari on iPhone and iPad."}</p>
            )}
          </section>
          {status && !room && <p className="hint" role="status">{status}</p>}
        </div>
      </div>
      {/* shown over the camera during a WebXR session */}
      <div ref={overlay} className={"ar-overlay" + (room ? " on" : "")}>
        <span className="pill glass">{status}</span>
        <button className="btn" onClick={() => session.current?.end()}>Done</button>
      </div>
    </div>,
    document.body,
  );
}

function TryOnView({ mode, onClose }: { mode: TryOnMode; onClose: () => void }) {
  const design = useStore((s) => s.design);
  const host = useRef<HTMLDivElement>(null);
  const job = useRef<TryOn | null>(null);
  const [status, setStatus] = useState("Starting…");
  const [progress, setProgress] = useState<number | undefined>(undefined);
  const [facing, setFacing] = useState<"user" | "environment">(mode === "ears" ? "user" : "environment");
  const wanted = useRef(facing);
  useEffect(() => {
    let live = true;
    startTryOn(host.current!, design, mode, (s, p) => { if (live) { setStatus(s); setProgress(p); } })
      .then((j) => {
        if (!live) return j.stop();
        job.current = j;
        // a camera switch tapped while loading
        if (wanted.current !== (mode === "ears" ? "user" : "environment")) j.setFacing(wanted.current);
      })
      .catch((e) => live && setStatus(e?.name === "NotAllowedError" ? "Camera access was blocked. Allow the camera for this site and try again." : "The camera couldn't start: " + (e?.message ?? e)));
    return () => { live = false; job.current?.stop(); job.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const flip = () => {
    const f = facing === "user" ? "environment" : "user";
    setFacing(f);
    wanted.current = f;
    job.current?.setFacing(f);
  };
  const photo = async () => {
    const b = await job.current?.snapshot();
    if (!b) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = `${(design.name || "piece").replace(/[^\w-]+/g, "_")}_try-on.jpg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return createPortal(
    <div className="tryon">
      <div ref={host} className="tryon-stage" />
      {status && (
        <span className="pill glass tryon-status" role="status">
          {status}
          {progress !== undefined && <span className="tryon-progress"><i style={{ width: `${Math.round(progress * 100)}%` }} /></span>}
        </span>
      )}
      <div className="tryon-bar">
        <button className="btn" onClick={onClose}>Close</button>
        <button className="btn" onClick={flip}>Switch camera</button>
        <button className="btn primary" onClick={photo}>Take photo</button>
      </div>
    </div>,
    document.body,
  );
}
