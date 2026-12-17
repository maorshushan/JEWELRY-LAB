import type { ReactNode } from "react";
import { createElement as h } from "react";

export interface JewelryType {
  id: "ring" | "pendant" | "earrings" | "hoops" | "bracelet";
  name: string;
  note: string;
  available: boolean;
  icon: () => ReactNode;
}

const svg = (...children: ReactNode[]) =>
  h("svg", { width: 40, height: 40, viewBox: "0 0 40 40", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true }, ...children);

export const JEWELRY_TYPES: JewelryType[] = [
  { id: "ring", name: "Ring", note: "Bands, signets, solitaires", available: true,
    icon: () => svg(h("ellipse", { key: 1, cx: 20, cy: 23, rx: 12, ry: 11 }), h("ellipse", { key: 2, cx: 20, cy: 23, rx: 8.5, ry: 7.5 }), h("path", { key: 3, d: "M16 11.5 20 6l4 5.5" })) },
  { id: "pendant", name: "Pendant", note: "Discs, hearts, stars and more", available: true,
    icon: () => svg(h("path", { key: 1, d: "M6 5c4 10 24 10 28 0" }), h("circle", { key: 2, cx: 20, cy: 15, r: 2 }), h("path", { key: 3, d: "M20 17l-6 9 6 9 6-9z" })) },
  { id: "earrings", name: "Earrings", note: "Studs and drops, sold as a pair", available: true,
    icon: () => svg(h("circle", { key: 1, cx: 13, cy: 10, r: 3 }), h("path", { key: 2, d: "M13 13v6l-4 6 4 6 4-6-4-6" }), h("circle", { key: 3, cx: 28, cy: 10, r: 3 }), h("path", { key: 4, d: "M28 13v6l-4 6 4 6 4-6-4-6" })) },
  { id: "hoops", name: "Hoop earrings", note: "Hoops and huggies, sold as a pair", available: true,
    icon: () => svg(h("circle", { key: 1, cx: 13, cy: 22, r: 8 }), h("circle", { key: 2, cx: 28, cy: 22, r: 8 })) },
  { id: "bracelet", name: "Bracelet", note: "Bangles and cuffs", available: true,
    icon: () => svg(h("ellipse", { key: 1, cx: 20, cy: 20, rx: 15, ry: 9 }), h("ellipse", { key: 2, cx: 20, cy: 19, rx: 12, ry: 6 })) },
];

/** The metals offered when starting a piece; every metal stays available in the editor. */
export const QUICK_METALS = ["y18", "w18", "r18", "y14", "pt950", "ag925", "ti", "blackrh"];

/** Short label for cards: "18K yellow", "Platinum", "Silver 925". */
export function metalShort(name: string) {
  return name
    .replace("Yellow Gold", "yellow")
    .replace("White Gold", "white")
    .replace("Rose Gold", "rose")
    .replace("Sterling Silver 925", "Silver 925")
    .replace(" (on silver)", "")
    .replace("Platinum 950", "Platinum")
    .replace("Palladium 950", "Palladium");
}
