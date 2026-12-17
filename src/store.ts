import { create } from "zustand";
import type { Design } from "./types";
import { STARTERS } from "./data/presets";

export type Tab = "shape" | "filters" | "stones" | "material" | "size" | "export";

export interface UIState {
  tab: Tab;
  sheet: "closed" | "half" | "full";
  envId: string;
  autoRotate: boolean;
  animate: boolean;
  photo: boolean; // high-res still being rendered → finest geometry, no overlays
  interacting: boolean; // slider/stone drag in progress → draft geometry
  placing: boolean; // next tap on the band adds a stone
  showProjects: boolean;
  showMeasure: boolean;
  quality: "auto" | "low" | "high";
  sparkle: number;
  snap: boolean; // dragged stones snap to rows, columns and the centre line
}

export type View = "home" | "editor";

interface Store {
  view: View;
  setView(v: View): void;
  design: Design;
  past: Design[];
  future: Design[];
  lastKey: string | null;
  lastTime: number;
  selectedStone: string | null;
  selectedFilter: string | null;
  projectId: string | null;
  dirty: boolean;
  ui: UIState;
  mutate(fn: (d: Design) => void, key?: string): void;
  setDesign(d: Design, resetHistory?: boolean): void;
  undo(): void;
  redo(): void;
  select(stone: string | null): void;
  selectFilter(id: string | null): void;
  setUI(p: Partial<UIState>): void;
  setProject(id: string | null): void;
  markSaved(): void;
}

const isMobile = typeof window !== "undefined" && window.matchMedia("(max-width: 820px)").matches;

function loadInitial(): Design {
  try {
    const raw = localStorage.getItem("rs.current");
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return STARTERS[0].make();
}

function initialView(): View {
  if (typeof location === "undefined") return "home";
  const q = new URLSearchParams(location.search);
  if (q.has("starter") || q.has("piece") || q.has("edit") || location.hash.startsWith("#d=")) return "editor";
  return "home";
}

export const useStore = create<Store>((set, get) => ({
  view: initialView(),
  setView(v) {
    set({ view: v });
  },
  design: loadInitial(),
  past: [],
  future: [],
  lastKey: null,
  lastTime: 0,
  selectedStone: null,
  selectedFilter: null,
  projectId: typeof localStorage !== "undefined" ? localStorage.getItem("rs.projectId") : null,
  dirty: false,
  ui: {
    tab: "shape",
    sheet: isMobile ? "closed" : "full",
    envId: "softbox",
    autoRotate: false,
    animate: false,
    photo: false,
    interacting: false,
    placing: false,
    showProjects: false,
    showMeasure: false,
    quality: "auto",
    sparkle: 1,
    snap: typeof localStorage === "undefined" || localStorage.getItem("jl.snap") !== "0",
  },
  mutate(fn, key) {
    const { design, past, lastKey, lastTime } = get();
    const next = structuredClone(design);
    fn(next);
    const now = performance.now();
    // coalesce rapid edits of the same control into one undo step
    const coalesce = key && key === lastKey && (key.startsWith("gesture:") || now - lastTime < 1200);
    set({
      design: next,
      past: coalesce ? past : [...past.slice(-80), design],
      future: [],
      lastKey: key ?? null,
      lastTime: now,
      dirty: true,
    });
  },
  setDesign(d, resetHistory = false) {
    const { design, past } = get();
    set({
      design: d,
      past: resetHistory ? [] : [...past.slice(-80), design],
      future: [],
      lastKey: null,
      selectedStone: null,
      selectedFilter: null,
      dirty: !resetHistory,
    });
  },
  undo() {
    const { past, design, future } = get();
    if (!past.length) return;
    set({ design: past[past.length - 1], past: past.slice(0, -1), future: [design, ...future], lastKey: null });
  },
  redo() {
    const { past, design, future } = get();
    if (!future.length) return;
    set({ design: future[0], future: future.slice(1), past: [...past, design], lastKey: null });
  },
  select(stone) {
    set({ selectedStone: stone });
  },
  selectFilter(id) {
    set({ selectedFilter: id });
  },
  setUI(p) {
    set({ ui: { ...get().ui, ...p } });
  },
  setProject(id) {
    set({ projectId: id });
    if (id) localStorage.setItem("rs.projectId", id);
    else localStorage.removeItem("rs.projectId");
  },
  markSaved() {
    set({ dirty: false });
  },
}));

// autosave the working design
let saveTimer = 0;
useStore.subscribe((s, prev) => {
  if (s.design === prev.design) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem("rs.current", JSON.stringify(s.design));
    } catch {
      /* quota */
    }
  }, 400);
});

export const isMobileDevice = isMobile;

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__store = useStore;
