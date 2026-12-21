import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { InstallPrompt } from "./ui/InstallPrompt";
import { Viewer } from "./scene/Viewer";
import { StudioPanel } from "./ui/StudioPanel";
import { LayersButton, LayersPanel } from "./ui/LayersPanel";
const ARModal = lazy(() => import("./ar/ARModal").then((m) => ({ default: m.ARModal })));
import { useStore, type Tab } from "./store";
import { ShapePanel } from "./ui/ShapePanel";
import { FiltersPanel } from "./ui/FiltersPanel";
import { StonesPanel } from "./ui/StonesPanel";
import { MaterialPanel } from "./ui/MaterialPanel";
import { MeasureModal, SizePanel } from "./ui/SizePanel";
import { Guide } from "./ui/Guide";
import { openGuide } from "./ui/Info";
import { ExportPanel, ShareButton, useDebounced } from "./ui/ExportPanel";
import { manufacturingCheck } from "./export/makeCheck";
import { saveCurrent } from "./ui/ProjectsModal";
import { Home } from "./home/Home";
import { goHome } from "./nav";
import { getProject, putProject } from "./storage/projects";
import { thumbnail } from "./export/exporters";
import { useRuntime } from "./runtime";
import { surprise } from "./ui/surprise";
import { designFromHash } from "./storage/share";
import { isPlateKind, kindInfo, kindOf } from "./data/kinds";
import { fittingProblem, openworkPiecesOf } from "./geometry/plate";
import { groupMembers } from "./geometry/stoneGroups";
import { metalById } from "./data/materials";
import { STARTERS } from "./data/presets";
import { Icons, UI } from "./ui/icons";

const TABS: { id: Tab; label: string }[] = [
  { id: "shape", label: "Shape" },
  { id: "filters", label: "Filters" },
  { id: "stones", label: "Stones" },
  { id: "material", label: "Metal" },
  { id: "size", label: "Size" },
  { id: "export", label: "Export" },
];

const PANELS: Record<Tab, () => ReactNode> = {
  shape: () => <ShapePanel />,
  filters: () => <FiltersPanel />,
  stones: () => <StonesPanel />,
  material: () => <MaterialPanel />,
  size: () => <SizePanel />,
  export: () => <ExportPanel />,
};

function SheetHandle() {
  const start = useRef<{ y: number; sheet: string } | null>(null);
  return (
    <div
      className="sheet-handle"
      onPointerDown={(e) => {
        start.current = { y: e.clientY, sheet: useStore.getState().ui.sheet };
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        if (!s) return;
        const dy = e.clientY - s.y;
        const order = ["closed", "half", "full"] as const;
        let i = order.indexOf(s.sheet as (typeof order)[number]);
        if (Math.abs(dy) < 8) i = i === 2 ? 1 : i + 1;
        else if (dy < -30) i = Math.min(2, i + 1);
        else if (dy > 30) i = Math.max(0, i - 1);
        useStore.getState().setUI({ sheet: order[i] });
      }}
    >
      <span />
    </div>
  );
}

export default function App() {
  const view = useStore((s) => s.view);
  return (
    <>
      {view === "home" ? <Home /> : <Editor />}
      <InstallPrompt />
      <Guide />
    </>
  );
}

/** A piece created from the home page has no picture yet: take one once the ring has rendered. */
function useAutoThumbnail(projectId: string | null) {
  useEffect(() => {
    if (!projectId) return;
    const t = setTimeout(async () => {
      const p = await getProject(projectId);
      const gl = useRuntime.getState().gl;
      if (p && !p.thumbnail && gl) await putProject({ ...p, thumbnail: thumbnail(gl) });
    }, 2500);
    return () => clearTimeout(t);
  }, [projectId]);
}

function Editor() {
  const ui = useStore((s) => s.ui);
  const design = useStore((s) => s.design);
  const [showAR, setShowAR] = useState(false);
  const fitProblem = useMemo(() => (isPlateKind(kindOf(design)) ? fittingProblem(design.shape) : null), [design]);
  // "can it be made?" errors, once the design has settled (the details are in Export)
  const settledDesign = useDebounced(design, 700);
  const makeErrors = useMemo(() => (settledDesign.stones.length ? manufacturingCheck(settledDesign).filter((i) => i.level === "error").length : 0), [settledDesign]);
  const owPieces = useMemo(() => openworkPiecesOf(design.shape, isPlateKind(kindOf(design))), [design]);
  const dirty = useStore((s) => s.dirty);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const projectId = useStore((s) => s.projectId);
  const fresh = useStore((s) => s.fresh);
  useAutoThumbnail(projectId);
  useEffect(() => {
    document.title = (design.name || "Untitled") + " · JEWELRY LAB";
  }, [design.name]);

  useEffect(() => {
    const starter = new URLSearchParams(location.search).get("starter");
    const st0 = STARTERS.find((s) => s.id === starter);
    if (st0) useStore.getState().setDesign(st0.make(), true);
    const shared = designFromHash();
    if (shared) {
      useStore.getState().setDesign(shared, true);
      useStore.getState().setProject(null);
      history.replaceState(null, "", location.pathname);
    }
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" && (e.target as HTMLInputElement).type !== "range") return;
      const st = useStore.getState();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        st.redo();
      } else if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveCurrent();
      } else if ((e.key === "Delete" || e.key === "Backspace") && (st.selectedStone || st.picked.length)) {
        const ids = st.picked.length ? st.picked : groupMembers(st.design.stones, st.selectedStone);
        st.mutate((d) => void (d.stones = d.stones.filter((s) => !ids.includes(s.id))));
        st.select(null);
      } else if (e.key === "Escape") {
        st.select(null);
        st.setUI({ placing: false, multi: false });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const setTab = (t: Tab) => {
    const st = useStore.getState();
    if (st.ui.tab === t && st.ui.sheet !== "closed" && window.innerWidth <= 820) st.setUI({ sheet: "closed" });
    else st.setUI({ tab: t, sheet: st.ui.sheet === "closed" ? "half" : st.ui.sheet });
  };
  const sizeLine = kindInfo(design).long(design.shape.innerDiameter);

  return (
    <div className={"app sheet-" + ui.sheet}>
      <header className="topbar">
        <button className="jl-btn jl-btn--ghost back-btn" onClick={() => goHome()} title="Back to your pieces (saves first)">
          {UI.back()}<span className="hide-sm">Pieces</span>
        </button>
        <img className="jl-logo brand-mark hide-sm" src={import.meta.env.BASE_URL + "brand/jl-wordmark-credit.svg"} alt="JEWELRY LAB by Maor Shushan" width={222} height={38} />
        <input
          className="design-name"
          value={design.name}
          onChange={(e) => useStore.getState().mutate((d) => void (d.name = e.target.value), "name")}
          aria-label="Design name"
        />
        <div className="top-actions">
          <button className="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo} onClick={() => useStore.getState().undo()}>{UI.undo()}</button>
          <button className="icon-btn" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo} onClick={() => useStore.getState().redo()}>{UI.redo()}</button>
          <button className={"btn" + (dirty || !projectId ? " primary" : "")} onClick={() => saveCurrent()} title="Save (Ctrl+S)">
            {dirty || !projectId ? UI.save() : UI.check()}<span className="hide-sm"> {projectId ? (dirty ? "Save" : "Saved") : "Save"}</span>
          </button>
          <button className="icon-btn" title="Jewellery guide: how pieces are made and what each part is" aria-label="Jewellery guide" onClick={() => openGuide()}>{UI.book()}</button>
          <span className="hide-sm"><ShareButton /></span>
        </div>
      </header>
      <div className="main">
        <div className="stage">
          <Viewer />
          <div className="stage-overlay top">
            <span className="jl-readout stage-readout"><b>{metalById(design.metal.id).name}</b> {sizeLine}</span>
            {fitProblem && <span className="pill warn-pill" title={fitProblem}>⚠ The fitting isn't attached: see Shape › Fitting</span>}
            {makeErrors > 0 && <button className="pill warn-pill" onClick={() => useStore.getState().setUI({ tab: "export", sheet: useStore.getState().ui.sheet === "closed" ? "half" : useStore.getState().ui.sheet })}>⚠ {makeErrors === 1 ? "A problem" : `${makeErrors} problems`} for casting or setting: see Export › Ready to make?</button>}
            {owPieces !== 1 && <span className="pill warn-pill">{owPieces === 0 ? "⚠ The openwork is too thin to make: see Shape › Openwork" : `⚠ The openwork has ${owPieces} loose pieces: see Shape › Openwork`}</span>}
            {ui.moveStamp && <span className="pill glass accent">Drag on the piece to move the stamp · <button className="link" onClick={() => useStore.getState().setUI({ moveStamp: false })}>Done</button></span>}
            {ui.placing && <span className="pill glass accent">Tap the ring to place a stone · <button className="link" onClick={() => useStore.getState().setUI({ placing: false })}>Done</button></span>}
          </div>
          <StudioPanel />
          <LayersPanel />
          {showAR && <Suspense fallback={null}><ARModal onClose={() => setShowAR(false)} /></Suspense>}
          {fresh && (
            <div className="surprise-cta">
              <button className="btn" onClick={() => { const st = useStore.getState(); st.setDesign(surprise(design)); st.setFresh(true); }}>{UI.dice()} Surprise me</button>
              <span>A random design to start from. Goes away once you edit.</span>
            </div>
          )}
          <div className="stage-overlay bottom">
            <LayersButton />
            <button className="fab" title="AR: try it on, or see it in your room" aria-label="AR: try it on, or see it in your room" onClick={() => setShowAR(true)}>{UI.ar()}</button>
            <button className={"fab" + (ui.studio ? " active" : "")} title="Studio: lighting and camera" aria-label="Studio: lighting and camera" aria-pressed={!!ui.studio} onClick={() => useStore.getState().setUI({ studio: ui.studio ? false : "light" })}>{UI.studio()}</button>
            <button className={"fab" + (ui.autoRotate ? " active" : "")} title="Turntable" aria-label="Turntable" onClick={() => useStore.getState().setUI({ autoRotate: !ui.autoRotate })}>{UI.rotate()}</button>
          </div>
        </div>
        <aside className="sidepanel">
          <SheetHandle />
          <nav className="tabs desktop-tabs">
            {TABS.map((t) => (
              <button key={t.id} className={"tab" + (ui.tab === t.id ? " active" : "")} onClick={() => setTab(t.id)}>
                <span className="tab-icon">{Icons[t.id]()}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </nav>
          <div className="panel-scroll">{PANELS[ui.tab]()}</div>
        </aside>
      </div>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.id} className={"tab" + (ui.tab === t.id && ui.sheet !== "closed" ? " active" : "")} onClick={() => setTab(t.id)}>
            <span className="tab-icon">{Icons[t.id]()}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <MeasureModal />
    </div>
  );
}
