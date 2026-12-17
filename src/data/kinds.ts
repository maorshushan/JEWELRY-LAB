// What differs between kinds of jewelry built on the band engine: base shapes,
// how sizes are named, and whether a piece is sold as a pair.
import type { Design, Kind } from "../types";
import { basesFor } from "./presets";
import { describeSize, SIZE_TABLE } from "./sizes";

export interface SizeOption { value: number; label: string }

export interface KindInfo {
  id: Kind;
  name: string; // "Ring"
  noun: string; // "ring"
  untitled: string;
  groups: string[];
  pair: boolean; // earrings come in twos: weights and prices are for the pair
  /** innerDiameter slider range and step, mm */
  range: [number, number, number];
  defaultDiameter: number;
  sizes: SizeOption[];
  /** Short size for cards: "US 7", "M · 62 mm", "20 mm" */
  short(d: number): string;
  /** Size line for the editor readout */
  long(d: number): string;
}

const BRACELET_SIZES: [string, number, string][] = [
  ["XS", 54, "small hands"], ["S", 58, "slim"], ["M", 62, "average"], ["L", 66, "large"], ["XL", 70, "very large"],
];
const braceletLetter = (d: number) => BRACELET_SIZES.reduce((a, b) => (Math.abs(b[1] - d) < Math.abs(a[1] - d) ? b : a))[0];

export const KINDS: Record<Kind, KindInfo> = {
  ring: {
    id: "ring", name: "Ring", noun: "ring", untitled: "Untitled ring", groups: ["Bands", "Signets", "Statement"], pair: false,
    range: [13, 24, 0.05], defaultDiameter: 17.3,
    sizes: SIZE_TABLE.map((r) => ({ value: r.diameter, label: `US ${r.us} · EU ${r.eu} · UK ${r.uk} · ${r.diameter.toFixed(1)} mm` })),
    short: (d) => `US ${describeSize(d).us}`,
    long: (d) => { const s = describeSize(d); return `US ${s.us} · EU ${s.eu} · ${d.toFixed(2)} mm`; },
  },
  bracelet: {
    id: "bracelet", name: "Bracelet", noun: "bracelet", untitled: "Untitled bracelet", groups: ["Bangles", "Cuffs"], pair: false,
    range: [48, 76, 0.5], defaultDiameter: 62,
    sizes: BRACELET_SIZES.map(([l, d, note]) => ({ value: d, label: `${l} · ${d} mm inside · ${note}` })),
    short: (d) => `${braceletLetter(d)} · ${d.toFixed(0)} mm`,
    long: (d) => `Size ${braceletLetter(d)} · ${d.toFixed(1)} mm inside · ${(Math.PI * d / 10).toFixed(1)} cm around`,
  },
  hoops: {
    id: "hoops", name: "Hoop earrings", noun: "hoops", untitled: "Untitled hoops", groups: ["Hoops", "Huggies"], pair: true,
    range: [6, 70, 0.5], defaultDiameter: 20,
    sizes: [8, 10, 12, 15, 20, 25, 30, 40, 50, 60].map((d) => ({ value: d, label: `${d} mm${d <= 12 ? " · huggie" : d >= 40 ? " · statement" : ""}` })),
    short: (d) => `${d.toFixed(0)} mm`,
    long: (d) => `${d.toFixed(1)} mm inside · pair`,
  },
  pendant: {
    id: "pendant", name: "Pendant", noun: "pendant", untitled: "Untitled pendant", groups: ["Discs", "Shapes"], pair: false,
    range: [6, 60, 0.5], defaultDiameter: 18,
    sizes: [10, 12, 15, 18, 20, 25, 30, 40].map((d) => ({ value: d, label: `${d} mm tall${d <= 12 ? " · charm" : d >= 30 ? " · statement" : ""}` })),
    short: (d) => `${d.toFixed(0)} mm`,
    long: (d) => `${d.toFixed(1)} mm tall`,
  },
  earrings: {
    id: "earrings", name: "Earrings", noun: "earrings", untitled: "Untitled earrings", groups: ["Studs", "Drops"], pair: true,
    range: [3, 40, 0.5], defaultDiameter: 7,
    sizes: [4, 5, 6, 7, 8, 10, 12, 15, 20, 25].map((d) => ({ value: d, label: `${d} mm tall${d <= 8 ? " · stud" : " · drop"}` })),
    short: (d) => `${d.toFixed(0)} mm`,
    long: (d) => `${d.toFixed(1)} mm tall · pair`,
  },
};
export const isPlateKind = (k: Kind) => k === "pendant" || k === "earrings";

export const kindOf = (d: Pick<Design, "kind">): Kind => d.kind ?? "ring";
export const kindInfo = (d: Pick<Design, "kind">) => KINDS[kindOf(d)];
export const basesOf = (k: Kind) => basesFor(k);
