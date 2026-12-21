import { Info } from "./Info";
import { useEffect, useMemo, useState } from "react";
import { isMobileDevice, useStore } from "../store";
import { metalById } from "../data/materials";
import { export3MF, exportGLB, exportOBJ, exportSTL, savePhoto, thumbnail, weightReport, type ExportMode } from "../export/exporters";
import { Section, Slider, Toggle } from "./controls";
import { UI } from "./icons";
import { RenderModal } from "./RenderModal";
import { downloadPiece, FILE_EXT } from "../storage/pieceFile";
import { useRuntime } from "../runtime";
import { manufacturingCheck, type MakeIssue } from "../export/makeCheck";
import type { TurntableFormat } from "../export/turntable";
import { shareLink } from "../storage/share";

export function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** A full turn of the piece as a video or a looping GIF, from the current view. */
function SpecSheetTool() {
  const design = useStore((s) => s.design);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true);
    setError("");
    setProgress(0);
    try {
      const { makeSpecSheet } = await import("../export/specSheet");
      const bytes = await makeSpecSheet(design, setProgress);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      a.download = (design.name || "piece").replace(/[^\w-]+/g, "_").toLowerCase() + "_spec.pdf";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className="hint">A PDF to send with the 3D file: a photo, front, side and top views with the overall dimensions, the size, metal and weight (in every metal), how the piece is built, the stone list with carats, the "ready to make?" check, and lines for notes.</p>
      <button className="btn primary" disabled={busy} onClick={go}>{busy ? `Making the PDF… ${Math.round(progress * 100)}%` : "Download spec sheet (PDF)"}</button>
      {error && <p className="warn-box">{error}</p>}
    </>
  );
}

function TurntableTool() {
  const design = useStore((s) => s.design);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [seconds, setSeconds] = useState(6);
  const go = async (format: TurntableFormat, size: number) => {
    setBusy(format);
    setError("");
    setProgress(0);
    try {
      const { recordTurntable } = await import("../export/turntable");
      await recordTurntable(design.name, { format, size, seconds, onProgress: setProgress });
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <p className="hint">The piece turns a full circle in the current view, lighting and background, cropped square for sharing.</p>
      <Slider label="Length of one turn" value={seconds} min={3} max={12} step={1} unit="s" onChange={setSeconds} />
      <div className="export-grid">
        <button className="btn" disabled={!!busy} onClick={() => go("mp4", isMobileDevice ? 720 : 1080)}>
          <b>Video</b><span>{busy === "mp4" ? `Recording… ${Math.round(progress * 100)}%` : `MP4, ${isMobileDevice ? 720 : 1080} px square`}</span>
        </button>
        <button className="btn" disabled={!!busy} onClick={() => go("gif", 480)}>
          <b>GIF</b><span>{busy === "gif" ? `Recording… ${Math.round(progress * 100)}%` : "Looping, 480 px"}</span>
        </button>
      </div>
      {busy && <p className="hint">Keep this tab open while it records.</p>}
      {error && <p className="warn-box">{error}</p>}
    </>
  );
}

/** The manufacturing check: what a caster and setter would flag, with a way to find the stones. */
function MakeCheck({ issues, wallOk, hasStones }: { issues: MakeIssue[]; wallOk: boolean; hasStones: boolean }) {
  const show = (ids: string[]) => {
    const st = useStore.getState();
    if (ids.length === 1) st.select(ids[0]);
    else { st.select(null); useStore.setState({ picked: ids }); }
    st.setUI({ tab: "stones", sheet: st.ui.sheet === "closed" ? "half" : st.ui.sheet });
  };
  if (!issues.length) {
    return <p className="make-ok">✓ {hasStones ? "Stone seats, the metal around them and the settings look castable." : "Nothing to flag."}{wallOk ? "" : " (See the thin wall above.)"}</p>;
  }
  return (
    <ul className="make-issues">
      {issues.map((i) => (
        <li key={i.title} className={i.level}>
          <b>{i.level === "error" ? "✕" : "⚠"} {i.title}</b>
          <span>{i.detail}</span>
          {i.stoneIds.length > 0 && <button className="link" onClick={() => show(i.stoneIds)}>Show {i.stoneIds.length === 1 ? "the stone" : "the stones"}</button>}
        </li>
      ))}
    </ul>
  );
}

const EXPORT_MODES: { id: ExportMode; label: string; note: string }[] = [
  { id: "metal", label: "Metal only (for casting)", note: "One solid, ready to print in wax or resin" },
  { id: "all", label: "Metal + stones in one file", note: "For rendering or checking the fit" },
  { id: "stones", label: "Stones as a separate file", note: "To order or place the stones" },
];

export function ExportPanel() {
  const design = useStore((s) => s.design);
  const settled = useDebounced(design, 350);
  const report = useMemo(() => weightReport(settled), [settled]);
  const issues = useMemo(() => manufacturingCheck(settled), [settled]);
  const [mode, setMode] = useState<ExportMode>(() => (localStorage.getItem("jl.exportMode") as ExportMode) || "metal");
  const [seats, setSeats] = useState(() => localStorage.getItem("jl.exportSeats") !== "0");
  const pickMode = (m: ExportMode) => { setMode(m); localStorage.setItem("jl.exportMode", m); };
  const hasStones = design.stones.some((s) => !s.hidden);
  const [busy, setBusy] = useState<string | null>(null);
  const [price, setPrice] = useState(() => localStorage.getItem("rs.price." + design.metal.id) ?? "");
  useEffect(() => setPrice(localStorage.getItem("rs.price." + design.metal.id) ?? ""), [design.metal.id]);
  const metal = metalById(design.metal.id);
  const run = async (label: string, fn: () => void | Promise<void>) => {
    setBusy(label);
    await new Promise((r) => setTimeout(r, 30));
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };
  const wallOk = report.minWall >= 0.795;
  const cost = Number(price) > 0 ? Number(price) * report.grams : 0;
  return (
    <div className="panel">
      <Section info="weight" title="Metal weight">
        <div className="weight-hero">
          <div className="big">{report.grams.toFixed(2)} <small>g</small></div>
          <div className="sub">{metal.name} · {(report.metalMm3 / 1000).toFixed(3)} cm³{report.pieces > 1 ? ` · pair, ${(report.grams / 2).toFixed(2)} g each` : ""}</div>
        </div>
        <div className="stats">
          <div><span>{report.pieces > 1 ? "Hoops and posts" : "Band"}</span><b>{(report.bandMm3 / 1000 * metal.density).toFixed(2)} g</b></div>
          <div><span>Settings</span><b>{(report.settingsMm3 / 1000 * metal.density).toFixed(2)} g</b></div>
          <div><span>Stones</span><b>{report.stoneCount} · {report.carats.toFixed(2)} ct</b></div>
          <div><span>Size (W×H×D)</span><b>{report.dims.x.toFixed(1)}×{report.dims.y.toFixed(1)}×{report.dims.z.toFixed(1)} mm</b></div>
          <div className={wallOk ? "" : "warn"}><span>Thinnest wall<Info id="wall-thickness" /></span><b>{report.minWall.toFixed(2)} mm {wallOk ? "✓" : "⚠"}</b></div>
        </div>
        {!wallOk && <p className="warn-box">Some areas are thinner than 0.8 mm, which may break or fail to cast. Increase the thickness or reduce the filter depth.</p>}
        <label className="ctl">
          <span className="ctl-label">Price per gram ({metal.name})</span>
          <input className="num wide" inputMode="decimal" placeholder="e.g. 85" value={price} onChange={(e) => {
            setPrice(e.target.value);
            localStorage.setItem("rs.price." + design.metal.id, e.target.value);
          }} />
        </label>
        {cost > 0 && <p className="pill big">Metal cost ≈ {cost.toFixed(0)}</p>}
      </Section>
      <Section title="Same design in other metals" open={false}>
        <table className="size-table">
          <tbody>
            {report.byMetal.map((m) => (
              <tr key={m.id} className={m.id === design.metal.id ? "active" : ""} onClick={() => useStore.getState().mutate((d) => { d.metal.id = m.id; d.metal.customColor = null; })}>
                <td>{m.name}</td><td>{m.grams.toFixed(2)} g</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section info="make-check" title="Ready to make?">
        <MakeCheck issues={issues} wallOk={wallOk} hasStones={hasStones} />
      </Section>
      <Section info="export-formats" title="Export 3D model">
        <div className="export-modes" role="radiogroup" aria-label="What goes in the STL / 3MF / OBJ file">
          {EXPORT_MODES.map((m) => (
            <button key={m.id} role="radio" aria-checked={mode === m.id} className={mode === m.id ? "active" : ""} onClick={() => pickMode(m.id)}>
              <b>{m.label}</b><span>{m.note}</span>
            </button>
          ))}
        </div>
        {mode !== "stones" && hasStones && (
          <Toggle info="seat" label="Cut stone seats and light holes" value={seats} onChange={(v) => { setSeats(v); localStorage.setItem("jl.exportSeats", v ? "1" : "0"); }} />
        )}
        <div className="export-grid">
          <button className="btn" disabled={!!busy || (mode === "stones" && !hasStones)} onClick={() => run("stl", () => exportSTL(design, mode, seats))}>
            <b>STL</b><span>3D printing, casting</span>
          </button>
          <button className="btn" disabled={!!busy || (mode === "stones" && !hasStones)} onClick={() => run("3mf", () => export3MF(design, mode, seats))}>
            <b>3MF</b><span>Modern printers, mm units</span>
          </button>
          <button className="btn" disabled={!!busy || (mode === "stones" && !hasStones)} onClick={() => run("obj", () => exportOBJ(design, mode, seats))}>
            <b>OBJ</b><span>CAD / Blender / Rhino</span>
          </button>
          <button className="btn" disabled={!!busy} onClick={() => run("glb", () => exportGLB(design))}>
            <b>GLB</b><span>Web, AR, with materials</span>
          </button>
        </div>
        {busy && <p className="hint">{busy === "glb" || mode === "stones" ? "Building" : "Merging the metal into one solid for"} {busy.toUpperCase()}…</p>}
        <p className="hint">Exports are in millimetres (GLB is in metres, always with stones and materials). The metal is one closed, watertight solid: band, prongs, bezels and extra parts merged. Seats follow each stone's pavilion; bezel and flush seats open straight up so the stone drops in, then the setter closes the metal over it. Light holes run through to the back. Stones are separate closed shells.</p>
      </Section>
      <Section title="JEWELRY LAB file">
        <PieceFileTool />
      </Section>
      <Section title="Render">
        <RenderTool />
      </Section>
      <Section info="spec-sheet" title="Spec sheet for the jeweller">
        <SpecSheetTool />
      </Section>
      <Section title="360° video">
        <TurntableTool />
      </Section>
      <Section title="Quick photo">
        <PhotoTool name={design.name} />
      </Section>
      <Section title="Share">
        <div className="row">
          <ShareButton />
        </div>
      </Section>
    </div>
  );
}

export function ShareButton() {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);
  return (
    <>
    <button className="btn" onClick={async () => {
      const url = shareLink(useStore.getState().design);
      try {
        if (navigator.share && /Mobi|Android/i.test(navigator.userAgent)) await navigator.share({ title: "My ring design", url });
        else await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      } catch {
        setFallback(url);
      }
    }}>{copied ? "Link copied" : "Share link"}</button>
    {fallback && (
      <div className="share-fallback" onClick={() => setFallback(null)}>
        <input readOnly value={fallback} onFocus={(e) => e.target.select()} onClick={(e) => e.stopPropagation()} autoFocus />
      </div>
    )}
    </>
  );
}

const PHOTO_SIZES = [
  { px: 2048, label: "HD", note: "2K · quick" },
  { px: 4096, label: "4K", note: "print & web" },
  { px: 6144, label: "6K", note: "large print" },
].filter((s) => !isMobileDevice || s.px <= 4096);

function PieceFileTool() {
  return (
    <>
      <button className="btn" onClick={() => {
        const gl = useRuntime.getState().gl;
        downloadPiece(useStore.getState().design, gl ? thumbnail(gl) : null);
      }}>{UI.download()} Download {FILE_EXT} file</button>
      <p className="hint">The whole piece in one file (readable JSON), like a .fig for Figma. Keep it, send it, or open it later from the home page, on any device. Drag it onto the home page to open it.</p>
    </>
  );
}

function RenderTool() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="jl-btn jl-btn--primary render-open" onClick={() => setOpen(true)}>{UI.camera()} Open render</button>
      <p className="hint">A path-traced, photo-real image like a Blender render: real reflections, light bouncing between metal and stones, refraction in the gems and optional depth of field. It refines over a minute or so; save the PNG when it looks right.</p>
      {open && <RenderModal onClose={() => setOpen(false)} />}
    </>
  );
}

function PhotoTool({ name }: { name: string }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const take = async (px: number) => {
    setBusy(px);
    setDone(null);
    try {
      const r = await savePhoto(px, name);
      if (r) setDone(`Saved ${r.width} × ${r.height} px PNG`);
    } catch {
      setDone("This device ran out of graphics memory. Try a smaller size.");
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <div className="export-grid">
        {PHOTO_SIZES.map((s) => (
          <button key={s.px} className="btn" disabled={busy !== null} onClick={() => take(s.px)}>
            <b>{s.label}</b><span>{busy === s.px ? "Rendering…" : s.note}</span>
          </button>
        ))}
      </div>
      <p className="hint">{done ?? "Renders the current view at full detail: the finest ring mesh, without the selection outline. Frame the ring first, then save."}</p>
    </>
  );
}
