import type { Design, FilterInstance, ShapeParams, Stone } from "../types";
import { defaultsOf } from "../geometry/ring";

export const uid = () => Math.random().toString(36).slice(2, 10);

export interface BasePreset {
  id: string;
  name: string;
  group: "Bands" | "Signets" | "Statement";
  shape: Partial<ShapeParams>;
}

const BASE: ShapeParams = {
  profile: "comfort",
  innerDiameter: 17.3,
  width: 4,
  thickness: 1.8,
  topWidth: 4,
  topThickness: 1.8,
  topFocus: 2,
  dome: 0.7,
  innerComfort: 0.55,
  edge: 0.45,
  concave: 0,
  plateau: 0,
  flatTop: 0,
  protectInner: true,
};

export const BASE_RINGS: BasePreset[] = [
  { id: "comfort", name: "Comfort band", group: "Bands", shape: {} },
  { id: "flat", name: "Flat band", group: "Bands", shape: { dome: 0.18, innerComfort: 0.3, edge: 0.22, width: 5, topWidth: 5, thickness: 1.7, topThickness: 1.7 } },
  { id: "dshape", name: "D-shape", group: "Bands", shape: { dome: 0.95, innerComfort: 0.1, edge: 0.5, width: 4.5, topWidth: 4.5, thickness: 2, topThickness: 2 } },
  { id: "wire", name: "Round wire", group: "Bands", shape: { dome: 1, innerComfort: 1, edge: 1, width: 2.4, topWidth: 2.4, thickness: 2.4, topThickness: 2.4 } },
  { id: "stacker", name: "Thin stacker", group: "Bands", shape: { width: 1.6, topWidth: 1.6, thickness: 1.5, topThickness: 1.5, dome: 0.8, innerComfort: 0.6, edge: 0.7 } },
  { id: "knife", name: "Knife edge", group: "Bands", shape: { dome: 2, edge: 1.8, innerComfort: 0.2, width: 3, topWidth: 3, thickness: 2.4, topThickness: 2.4 } },
  { id: "square", name: "Square wire", group: "Bands", shape: { dome: 0.12, innerComfort: 0.12, edge: 0.12, width: 2.8, topWidth: 2.8, thickness: 2.8, topThickness: 2.8 } },
  { id: "concave", name: "Concave", group: "Bands", shape: { dome: 0.25, innerComfort: 0.35, edge: 0.3, concave: 0.65, width: 6, topWidth: 6, thickness: 2.2, topThickness: 2.2 } },
  { id: "wide", name: "Wide cigar", group: "Bands", shape: { width: 9, topWidth: 10, thickness: 2, topThickness: 2.4, dome: 0.6, edge: 0.35 } },
  { id: "solitaire", name: "Tapered solitaire", group: "Bands", shape: { width: 2.6, topWidth: 1.8, thickness: 1.6, topThickness: 1.9, topFocus: 4, dome: 0.8, edge: 0.6 } },
  { id: "signet-s", name: "Signet · small round", group: "Signets", shape: { width: 2.6, thickness: 1.7, topWidth: 8.5, topThickness: 4.6, topFocus: 9, flatTop: 1.4, dome: 0.75, edge: 0.4 } },
  { id: "signet-oval", name: "Signet · oval", group: "Signets", shape: { width: 3, thickness: 1.8, topWidth: 12.5, topThickness: 5, topFocus: 6, flatTop: 1.6, dome: 0.75, edge: 0.4 } },
  { id: "signet-sq", name: "Signet · square", group: "Signets", shape: { width: 3.2, thickness: 1.9, topWidth: 11, topThickness: 5.2, topFocus: 7, plateau: 1, flatTop: 1.8, dome: 0.6, edge: 0.28 } },
  { id: "signet-l", name: "Signet · large chunky", group: "Signets", shape: { width: 5, thickness: 2.6, topWidth: 15, topThickness: 6.5, topFocus: 4.5, plateau: 0.5, flatTop: 2.4, dome: 0.7, edge: 0.35 } },
  { id: "signet-pinky", name: "Signet · pinky", group: "Signets", shape: { innerDiameter: 15.3, width: 2.4, thickness: 1.6, topWidth: 7.5, topThickness: 4, topFocus: 9, flatTop: 1.2, dome: 0.75, edge: 0.4 } },
  { id: "dome", name: "Bold dome", group: "Statement", shape: { width: 5, thickness: 2, topWidth: 13, topThickness: 6, topFocus: 3, dome: 0.9, edge: 0.6 } },
  { id: "saddle", name: "Saddle", group: "Statement", shape: { width: 8, thickness: 2, topWidth: 16, topThickness: 3, topFocus: 3, concave: 0.5, dome: 0.4, edge: 0.3 } },
];

export function baseShape(id: string, keepDiameter?: number): ShapeParams {
  const p = BASE_RINGS.find((b) => b.id === id) ?? BASE_RINGS[0];
  const s = { ...BASE, ...p.shape, profile: p.id };
  if (keepDiameter) s.innerDiameter = keepDiameter;
  return s;
}

export function makeFilter(type: string, params: Record<string, number | boolean | string> = {}): FilterInstance {
  return { id: uid(), type, enabled: true, params: { ...defaultsOf(type), ...params } };
}

export function makeStone(over: Partial<Stone> = {}): Stone {
  return {
    id: uid(),
    cut: "round",
    gem: "diamond",
    size: 5,
    u: 0.25,
    v: 0,
    rotation: 0,
    tilt: 0,
    lift: 0,
    setting: "prong4",
    settingMetal: null,
    mirror: false,
    ...over,
  };
}

export function blankDesign(): Design {
  return {
    name: "Untitled ring",
    shape: baseShape("comfort"),
    filters: [],
    stones: [],
    inlays: [],
    metal: { id: "y18", finish: "polished", customColor: null },
  };
}

export interface StarterDesign {
  id: string;
  name: string;
  make(): Design;
}

const d = (name: string, base: string, extra: Partial<Design>): Design => ({
  ...blankDesign(),
  name,
  shape: baseShape(base),
  ...extra,
});

export const STARTERS: StarterDesign[] = [
  {
    id: "liquid", name: "Liquid Gold",
    make: () => d("Liquid Gold", "wide", { filters: [makeFilter("fluid", { amount: 1.4, drips: 6 })] }),
  },
  {
    id: "drip", name: "Molten Drip",
    make: () => d("Molten Drip", "flat", {
      metal: { id: "ag925", finish: "polished", customColor: null },
      filters: [makeFilter("melt", { coat: 0.9, drips: 9, dripLength: 8 })],
    }),
  },
  {
    id: "twist", name: "Twisted Knife",
    make: () => d("Twisted Knife", "knife", {
      metal: { id: "r18", finish: "polished", customColor: null },
      filters: [makeFilter("twist", { turns: 4 })],
    }),
  },
  {
    id: "crystal", name: "Crystal Shard",
    make: () => d("Crystal Shard", "dome", {
      metal: { id: "pt950", finish: "polished", customColor: null },
      shape: baseShape("wide"),
      filters: [makeFilter("crystal", { facets: 11, rows: 2, depth: 1, chaos: 0.45 })],
      stones: [makeStone({ cut: "emerald", gem: "emerald", size: 5, setting: "bezel" })],
    }),
  },
  {
    id: "hammered", name: "Hammered Stars",
    make: () => d("Hammered Stars", "flat", {
      shape: { ...baseShape("flat"), width: 6, topWidth: 6 },
      metal: { id: "y18", finish: "satin", customColor: null },
      filters: [makeFilter("hammered", { size: 2.2, depth: 0.22 })],
      stones: [
        makeStone({ size: 2, setting: "flush", u: 0.25, v: -0.12 }),
        makeStone({ size: 1.6, setting: "flush", u: 0.3, v: 0.15 }),
        makeStone({ size: 1.3, setting: "flush", u: 0.18, v: 0.08, gem: "sapphire" }),
        makeStone({ size: 1.8, setting: "flush", u: 0.62, v: -0.05 }),
        makeStone({ size: 1.2, setting: "flush", u: 0.9, v: 0.12, gem: "champagne" }),
      ],
    }),
  },
  {
    id: "opal", name: "Opal Inlay",
    make: () => d("Opal Inlay", "flat", {
      shape: { ...baseShape("flat"), width: 6, topWidth: 6, thickness: 2, topThickness: 2 },
      metal: { id: "ti", finish: "brushed", customColor: null },
      inlays: [{ id: uid(), material: "opal", center: 0, width: 0.55, depth: 0.6, arcCenter: 90, arcSpan: 360 }],
    }),
  },
  {
    id: "solitaire", name: "Classic Solitaire",
    make: () => d("Classic Solitaire", "solitaire", {
      metal: { id: "pt950", finish: "polished", customColor: null },
      stones: [makeStone({ size: 6.5, setting: "prong6" })],
    }),
  },
  {
    id: "signet", name: "Heart Signet",
    make: () => d("Heart Signet", "signet-oval", {
      filters: [makeFilter("stamp", { glyph: "♥", size: 6, depth: -0.4, angle: 90 })],
    }),
  },
  {
    id: "glitch", name: "Glitch Band",
    make: () => d("Glitch Band", "square", {
      metal: { id: "blackrh", finish: "polished", customColor: null },
      shape: { ...baseShape("square"), width: 4, topWidth: 4 },
      filters: [makeFilter("glitch", { slices: 40, chance: 0.5 })],
      stones: [makeStone({ cut: "princess", gem: "ruby", size: 3, setting: "flush", v: 0 })],
    }),
  },
  {
    id: "rope", name: "Rope & Pearl",
    make: () => d("Rope & Pearl", "wire", {
      shape: { ...baseShape("wire"), width: 3, topWidth: 3, thickness: 3, topThickness: 3 },
      filters: [makeFilter("rope", { strands: 3, twists: 18 })],
      stones: [makeStone({ cut: "pearl", gem: "pearl", size: 7, setting: "none" })],
    }),
  },
];
