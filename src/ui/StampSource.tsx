import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ParamValue } from "../types";
import { decodeMask, encodeMask, MASK_SIZE, maskIsEmpty, maskToDataURL, otsu, STAMP_GLYPHS, SYMBOL_FONTS } from "../geometry/stampMask";
import { UI } from "./icons";

const INK = "#2a2a2d";

/** Gallery picker for the stamp shape: symbols, text, your own drawing or an uploaded image. */
export function StampSourceControl({ label, value, mask, onChange }: {
  label: string;
  value: string;
  mask: string;
  onChange: (patch: Record<string, ParamValue>) => void;
}) {
  const [modal, setModal] = useState<null | "draw" | "image">(null);
  const thumb = useMemo(() => {
    const m = decodeMask(mask);
    return m ? maskToDataURL(m.bits, m.size, INK, 96) : "";
  }, [mask]);
  const apply = (m: string) => {
    onChange({ glyph: "custom", mask: m });
    setModal(null);
  };
  return (
    <div className="ctl stamp-src">
      <span className="ctl-label">{label}</span>
      <div className="stamp-gallery" role="radiogroup" aria-label={label}>
        {STAMP_GLYPHS.map((g) => (
          <Tile key={g.value} title={g.label} checked={value === g.value} onClick={() => onChange({ glyph: g.value })}>
            <span className="stamp-glyph" style={{ fontFamily: SYMBOL_FONTS }}>{g.value}</span>
          </Tile>
        ))}
        <Tile title="Your text" checked={value === "text"} onClick={() => onChange({ glyph: "text" })} caption="Text">
          <span className="stamp-glyph stamp-glyph--text">Aa</span>
        </Tile>
        {thumb && (
          <Tile title="Your shape" checked={value === "custom"} onClick={() => onChange({ glyph: "custom" })} caption="Yours">
            <img src={thumb} alt="" draggable={false} />
          </Tile>
        )}
        <Tile title="Draw your own" onClick={() => setModal("draw")} caption="Draw" action>
          {UI.pen()}
        </Tile>
        <Tile title="Use an image or SVG" onClick={() => setModal("image")} caption="Image" action>
          {UI.image()}
        </Tile>
      </div>
      {modal === "draw" && <DrawModal initial={mask} onApply={apply} onClose={() => setModal(null)} />}
      {modal === "image" && <ImageModal onApply={apply} onClose={() => setModal(null)} />}
    </div>
  );
}

function Tile({ title, checked, onClick, caption, action, children }: {
  title: string;
  checked?: boolean;
  onClick: () => void;
  caption?: string;
  action?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={"stamp-tile" + (action ? " stamp-tile--action" : "")}
      role={action ? undefined : "radio"}
      aria-checked={action ? undefined : !!checked}
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      <span className="stamp-tile__art">{children}</span>
      {caption && <span className="stamp-tile__cap">{caption}</span>}
    </button>
  );
}

// ---------- shared modal shell ----------

function Modal({ title, onClose, children, foot }: { title: string; onClose: () => void; children: ReactNode; foot: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="jl-scrim">
      <div className="jl-modal stamp-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="jl-modal__head">
          <h2 className="jl-modal__title">{title}</h2>
          <button className="jl-btn jl-btn--ghost jl-btn--icon" aria-label="Close" onClick={onClose}>{UI.close()}</button>
        </div>
        <div className="jl-modal__body">{children}</div>
        <div className="jl-modal__foot">{foot}</div>
      </div>
    </div>,
    document.body,
  );
}

function alphaToBits(g: CanvasRenderingContext2D) {
  const d = g.getImageData(0, 0, MASK_SIZE, MASK_SIZE).data;
  const bits = new Uint8Array(MASK_SIZE * MASK_SIZE);
  for (let i = 0; i < bits.length; i++) bits[i] = d[i * 4 + 3] >= 128 ? 1 : 0;
  return bits;
}

// ---------- draw ----------

function DrawModal({ initial, onApply, onClose }: { initial: string; onApply: (mask: string) => void; onClose: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [brush, setBrush] = useState(18);
  const [history, setHistory] = useState<ImageData[]>([]);
  const [empty, setEmpty] = useState(true);
  const last = useRef<{ x: number; y: number } | null>(null);
  const ctx = () => cv.current!.getContext("2d", { willReadFrequently: true })!;

  useEffect(() => {
    const m = decodeMask(initial);
    if (!m) return;
    const g = ctx();
    const img = g.createImageData(MASK_SIZE, MASK_SIZE);
    // nearest-neighbour copy (masks are stored at MASK_SIZE, but stay safe for other sizes)
    for (let y = 0; y < MASK_SIZE; y++)
      for (let x = 0; x < MASK_SIZE; x++) {
        const sx = Math.floor((x * m.size) / MASK_SIZE), sy = Math.floor((y * m.size) / MASK_SIZE);
        if (!m.bits[sy * m.size + sx]) continue;
        const i = (y * MASK_SIZE + x) * 4;
        img.data[i] = 42; img.data[i + 1] = 42; img.data[i + 2] = 45; img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
    setEmpty(maskIsEmpty(m.bits));
  }, [initial]);

  const pt = (e: RPointerEvent | PointerEvent) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * MASK_SIZE, y: ((e.clientY - r.top) / r.height) * MASK_SIZE };
  };
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const g = ctx();
    g.globalCompositeOperation = tool === "eraser" ? "destination-out" : "source-over";
    g.strokeStyle = g.fillStyle = INK;
    g.lineWidth = brush;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    if (a.x === b.x && a.y === b.y) {
      g.arc(a.x, a.y, brush / 2, 0, Math.PI * 2);
      g.fill();
    } else {
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    g.globalCompositeOperation = "source-over";
  };
  const down = (e: RPointerEvent) => {
    e.preventDefault();
    cv.current!.setPointerCapture(e.pointerId);
    const snap = ctx().getImageData(0, 0, MASK_SIZE, MASK_SIZE);
    setHistory((h) => [...h.slice(-29), snap]);
    const p = pt(e);
    last.current = p;
    stroke(p, p);
  };
  const move = (e: RPointerEvent) => {
    if (!last.current) return;
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of evs.length ? evs : [e.nativeEvent]) {
      const p = pt(ev);
      stroke(last.current, p);
      last.current = p;
    }
  };
  const up = () => {
    if (!last.current) return;
    last.current = null;
    setEmpty(maskIsEmpty(alphaToBits(ctx())));
  };
  const undo = () => {
    const h = history[history.length - 1];
    if (!h) return;
    ctx().putImageData(h, 0, 0);
    setHistory(history.slice(0, -1));
    setEmpty(maskIsEmpty(alphaToBits(ctx())));
  };
  const clear = () => {
    const g = ctx();
    setHistory((h) => [...h.slice(-29), g.getImageData(0, 0, MASK_SIZE, MASK_SIZE)]);
    g.clearRect(0, 0, MASK_SIZE, MASK_SIZE);
    setEmpty(true);
  };

  return (
    <Modal
      title="Draw a stamp"
      onClose={onClose}
      foot={<>
        <span className="stamp-hint">Dark areas are pressed into the metal.</span>
        <span className="stamp-foot-actions">
          <button className="jl-btn jl-btn--ghost" onClick={onClose}>Cancel</button>
          <button className="jl-btn jl-btn--primary" disabled={empty} onClick={() => onApply(encodeMask(alphaToBits(ctx())))}>Use drawing</button>
        </span>
      </>}
    >
      <div className="stamp-tools">
        <div className="jl-seg" role="group" aria-label="Tool">
          <button aria-pressed={tool === "pen"} onClick={() => setTool("pen")}>{UI.pen()} Pen</button>
          <button aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")}>{UI.eraser()} Eraser</button>
        </div>
        <label className="stamp-brush">
          <span className="jl-label">Brush</span>
          <input type="range" min={3} max={72} step={1} value={brush} onChange={(e) => setBrush(Number(e.target.value))} />
          <span className="stamp-brush__dot" style={{ width: (brush / MASK_SIZE) * 220, height: (brush / MASK_SIZE) * 220 }} />
        </label>
        <span className="stamp-tools__end">
          <button className="jl-btn jl-btn--ghost jl-btn--sm" onClick={undo} disabled={!history.length}>{UI.undo()} Undo</button>
          <button className="jl-btn jl-btn--ghost jl-btn--sm" onClick={clear} disabled={empty}>{UI.trash()} Clear</button>
        </span>
      </div>
      <div className="stamp-canvas jl-grid-bg">
        <canvas
          ref={cv}
          width={MASK_SIZE}
          height={MASK_SIZE}
          className={tool === "eraser" ? "erasing" : ""}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
      </div>
    </Modal>
  );
}

// ---------- image / SVG ----------

function ImageModal({ onApply, onClose }: { onApply: (mask: string) => void; onClose: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const [lum, setLum] = useState<Uint8Array | null>(null);
  const [threshold, setThreshold] = useState(128);
  const [invert, setInvert] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");

  const load = (f: File) => {
    setError("");
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      const S = MASK_SIZE, pad = S * 0.04;
      const c = document.createElement("canvas");
      c.width = c.height = S;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, S, S);
      const w = img.naturalWidth || S, h = img.naturalHeight || S;
      const k = (S - pad * 2) / Math.max(w, h);
      g.imageSmoothingQuality = "high";
      g.drawImage(img, (S - w * k) / 2, (S - h * k) / 2, w * k, h * k);
      URL.revokeObjectURL(url);
      const d = g.getImageData(0, 0, S, S).data;
      const l = new Uint8Array(S * S);
      for (let i = 0; i < l.length; i++) l[i] = Math.round(0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]);
      const t = otsu(l);
      // most images have a light background; if most of it is dark, the subject is probably light
      let dark = 0;
      for (let i = 0; i < l.length; i++) if (l[i] < t) dark++;
      setThreshold(Math.round(t));
      setInvert(dark > l.length * 0.55);
      setLum(l);
      setName(f.name);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("That file couldn't be read. Try an SVG, PNG, JPG or WebP image.");
    };
    img.src = url;
  };

  const bits = useMemo(() => {
    if (!lum) return null;
    const b = new Uint8Array(lum.length);
    for (let i = 0; i < lum.length; i++) b[i] = (lum[i] < threshold) !== invert ? 1 : 0;
    return b;
  }, [lum, threshold, invert]);

  useEffect(() => {
    const c = preview.current;
    if (!c || !bits) return;
    const g = c.getContext("2d")!;
    const img = g.createImageData(MASK_SIZE, MASK_SIZE);
    for (let i = 0; i < bits.length; i++) {
      if (!bits[i]) continue;
      img.data[i * 4] = 42; img.data[i * 4 + 1] = 42; img.data[i * 4 + 2] = 45; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, [bits]);

  const empty = !bits || maskIsEmpty(bits);
  return (
    <Modal
      title="Stamp from an image"
      onClose={onClose}
      foot={<>
        <span className="stamp-hint">Works best with a black-and-white logo, icon or SVG.</span>
        <span className="stamp-foot-actions">
          <button className="jl-btn jl-btn--ghost" onClick={onClose}>Cancel</button>
          <button className="jl-btn jl-btn--primary" disabled={empty} onClick={() => bits && onApply(encodeMask(bits))}>Use image</button>
        </span>
      </>}
    >
      <input
        ref={file}
        type="file"
        accept="image/svg+xml,image/png,image/jpeg,image/webp,.svg"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) load(f);
          e.target.value = "";
        }}
      />
      {!lum ? (
        <button className="stamp-drop" onClick={() => file.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) load(f);
          }}>
          {UI.upload()}
          <strong>Choose an image</strong>
          <span>SVG, PNG, JPG or WebP. Black and white works best.</span>
        </button>
      ) : (
        <>
          <div className="stamp-tools">
            <span className="stamp-file" title={name}>{name}</span>
            <button className="jl-btn jl-btn--ghost jl-btn--sm" onClick={() => file.current?.click()}>{UI.upload()} Another image</button>
          </div>
          <div className="stamp-canvas jl-grid-bg"><canvas ref={preview} width={MASK_SIZE} height={MASK_SIZE} /></div>
          <div className="stamp-tools">
            <label className="stamp-brush stamp-brush--wide">
              <span className="jl-label">Threshold</span>
              <input type="range" min={1} max={254} step={1} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
              <span className="jl-readout">{threshold}</span>
            </label>
            <button className="jl-chip" aria-pressed={invert} onClick={() => setInvert(!invert)}>Invert</button>
          </div>
        </>
      )}
      {error && <p className="stamp-error" role="alert">{error}</p>}
    </Modal>
  );
}
