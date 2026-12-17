import { useEffect, useRef, type ReactNode } from "react";
import { Viewer } from "./scene/Viewer";
import { useStore, type Tab } from "./store";
import { ShapePanel } from "./ui/ShapePanel";
import { FiltersPanel } from "./ui/FiltersPanel";
import { StonesPanel } from "./ui/StonesPanel";
import { MaterialPanel } from "./ui/MaterialPanel";
import { MeasureModal, SizePanel } from "./ui/SizePanel";
import { ExportPanel, ShareButton } from "./ui/ExportPanel";
import { ProjectsModal, saveCurrent } from "./ui/ProjectsModal";
import { surprise } from "./ui/surprise";
import { designFromHash } from "./storage/share";
import { describeSize } from "./data/sizes";
import { metalById } from "./data/materials";
import { STARTERS } from "./data/presets";
import { Icons } from "./ui/icons";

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
  const ui = useStore((s) => s.ui);
  const design = useStore((s) => s.design);
  const dirty = useStore((s) => s.dirty);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const projectId = useStore((s) => s.projectId);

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
      } else if ((e.key === "Delete" || e.key === "Backspace") && st.selectedStone) {
        const id = st.selectedStone;
        st.mutate((d) => void (d.stones = d.stones.filter((s) => s.id !== id)));
        st.select(null);
      } else if (e.key === "Escape") {
        st.select(null);
        st.setUI({ placing: false });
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
  const size = describeSize(design.shape.innerDiameter);

  return (
    <div className={"app sheet-" + ui.sheet}>
      <header className="topbar">
        <div className="brand">
          <span className="logo">💍</span>
          <span className="brand-name">JEWELRY LAB<small>by Maor Shushan</small></span>
        </div>
        <input
          className="design-name"
          value={design.name}
          onChange={(e) => useStore.getState().mutate((d) => void (d.name = e.target.value), "name")}
          aria-label="Design name"
        />
        <div className="top-actions">
          <button className="icon-btn" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => useStore.getState().undo()}>↶</button>
          <button className="icon-btn" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={() => useStore.getState().redo()}>↷</button>
          <button className="btn surprise" title="Random design" onClick={() => useStore.getState().setDesign(surprise(design))}>🎲<span className="hide-sm"> Surprise me</span></button>
          <button className="btn" onClick={() => useStore.getState().setUI({ showProjects: true })}>📁<span className="hide-sm"> My designs</span></button>
          <button className={"btn" + (dirty || !projectId ? " primary" : "")} onClick={() => saveCurrent()} title="Save (Ctrl+S)">
            💾<span className="hide-sm"> {projectId ? (dirty ? "Save" : "Saved") : "Save"}</span>
          </button>
          <span className="hide-sm"><ShareButton /></span>
        </div>
      </header>
      <div className="main">
        <div className="stage">
          <Viewer />
          <div className="stage-overlay top">
            <span className="pill glass">{metalById(design.metal.id).name} · US {size.us} / EU {size.eu}</span>
            {ui.placing && <span className="pill glass accent">Tap the ring to place a stone · <button className="link" onClick={() => useStore.getState().setUI({ placing: false })}>Done</button></span>}
          </div>
          <div className="stage-overlay bottom">
            <button className={"fab" + (ui.autoRotate ? " active" : "")} title="Turntable" onClick={() => useStore.getState().setUI({ autoRotate: !ui.autoRotate })}>⟳</button>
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
      <ProjectsModal />
      <MeasureModal />
    </div>
  );
}
