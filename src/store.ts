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
  multi: boolean; // taps on stones add them to (or take them from) a multiple selection
  layers: boolean; // the layers panel is open
  moveStamp: boolean; // dragging on the piece moves the selected stamp filter
  showProjects: boolean;
  showMeasure: boolean;
  /** the jewellery guide: null = closed, "" = open at the start, or the entry to open at */
  guide: string | null;
  quality: "auto" | "low" | "high";
  sparkle: number;
  snap: boolean; // dragged stones snap to rows, columns and the centre line
  /** degrees the studio lights are turned around the piece (added to the preset's own turn) */
  lightTurn: number;
  /** exposure multiplier on top of the preset's */
  brightness: number;
  /** camera lens, mm (35 mm-equivalent focal length) */
  lens: number;
  /** the floating Studio panel (lighting and camera) */
  studio: false | "light" | "camera";
}

/** UI settings that are remembered between visits. */
const STUDIO_KEYS = ["envId", "lightTurn", "brightness", "lens", "sparkle"] as const;
function savedStudio(): Partial<UIState> {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem("jl.studio") : null;
    const v = raw ? JSON.parse(raw) : {};
    const out: Record<string, unknown> = {};
    for (const k of STUDIO_KEYS) if (k in v && (typeof v[k] === "number" || typeof v[k] === "string")) out[k] = v[k];
    return out as Partial<UIState>;
  } catch {
    return {};
  }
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
  /** stones picked together (shift-click, or Select several): a multiple selection */
  picked: string[];
  selectedFilter: string | null;
  projectId: string | null;
  dirty: boolean;
  /** a piece just started and not edited yet: offers "Surprise me" */
  fresh: boolean;
  setFresh(v: boolean): void;
  ui: UIState;
  mutate(fn: (d: Design) => void, key?: string): void;
  setDesign(d: Design, resetHistory?: boolean): void;
  undo(): void;
  redo(): void;
  select(stone: string | null): void;
  /** add a stone (and its whole group) to the multiple selection, or take it out */
  togglePick(stone: string): void;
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
  picked: [],
  selectedFilter: null,
  projectId: typeof localStorage !== "undefined" ? localStorage.getItem("rs.projectId") : null,
  dirty: false,
  fresh: false,
  setFresh(v) {
    set({ fresh: v });
  },
  ui: {
    tab: "shape",
    sheet: isMobile ? "closed" : "full",
    envId: "softbox",
    autoRotate: false,
    animate: false,
    photo: false,
    interacting: false,
    placing: false,
    multi: false,
    layers: !isMobile && (typeof localStorage === "undefined" || localStorage.getItem("jl.layers") !== "0"),
    moveStamp: false,
    showProjects: false,
    showMeasure: false,
    guide: null,
    quality: "auto",
    sparkle: 1,
    snap: typeof localStorage === "undefined" || localStorage.getItem("jl.snap") !== "0",
    lightTurn: 0,
    brightness: 1,
    lens: 45,
    studio: false,
    ...savedStudio(),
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
      fresh: false,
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
      picked: [],
      selectedFilter: null,
      dirty: !resetHistory,
      fresh: false,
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
    set({ selectedStone: stone, picked: [] });
  },
  togglePick(id) {
    const { design, selectedStone, picked } = get();
    const members = (x: string | null) => {
      const s = x && design.stones.find((q) => q.id === x);
      if (!s) return [];
      return s.group ? design.stones.filter((q) => q.group === s.group).map((q) => q.id) : [s.id];
    };
    // a single selection becomes the start of the multiple one
    let next = picked.length ? [...picked] : members(selectedStone);
    const m = members(id);
    if (m.every((x) => next.includes(x))) next = next.filter((x) => !m.includes(x));
    else next = [...next, ...m.filter((x) => !next.includes(x))];
    set({ picked: next, selectedStone: null });
  },
  selectFilter(id) {
    set({ selectedFilter: id });
  },
  setUI(p) {
    const ui = { ...get().ui, ...p };
    set({ ui });
    if (STUDIO_KEYS.some((k) => k in p)) {
      try {
        localStorage.setItem("jl.studio", JSON.stringify(Object.fromEntries(STUDIO_KEYS.map((k) => [k, ui[k]]))));
      } catch { /* storage full or blocked */ }
    }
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
