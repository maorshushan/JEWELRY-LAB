// A spec sheet for the jeweller, as a PDF: a photo of the piece, front, side and top views with
// their overall dimensions, the metal and its weight, the size, how the piece is built, the
// stone list and the "ready to make?" check, with room for notes.
import * as THREE from "three";
import type { Design, SettingType } from "../types";
import { A4, Pdf, textWidth, wrap, type Gray } from "./pdf";
import { buildParts, weightReport } from "./exporters";
import { manufacturingCheck } from "./makeCheck";
import { CUTS, caratWeight, getCut } from "../gems/cuts";
import { gemById, inlayById, metalById, METALS } from "../data/materials";
import { kindInfo, isPlateKind, kindOf } from "../data/kinds";
import { describeSize } from "../data/sizes";
import { FILTERS } from "../geometry/filters";
import { plateOf } from "../geometry/plate";
import { splitOf } from "../geometry/ring";
import { hollowOf } from "../geometry/hollow";
import { moveCamera, useRuntime } from "../runtime";
import { useStore } from "../store";

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const frames = async (n: number) => {
  for (let i = 0; i < n; i++) await nextFrame();
};

interface View {
  id: string;
  label: string;
  az: number;
  el: number;
  /** world axes along the image's width and height, for the dimension lines */
  h?: "x" | "z";
  v?: "y" | "z";
}
const ORTHO: View[] = [
  { id: "front", label: "Front", az: 0, el: 0, h: "x", v: "y" },
  { id: "side", label: "Side", az: 90, el: 0, h: "z", v: "y" },
  { id: "top", label: "Top", az: 0, el: 89, h: "x", v: "z" },
];

interface Shot {
  canvas: HTMLCanvasElement;
  /** the piece's outline box in the image, as fractions of its width and height */
  box: { x0: number; x1: number; y0: number; y1: number };
}

/** The piece's world box: body, settings and stones. */
function pieceBox(design: Design) {
  const parts = buildParts(design, "normal");
  const box = new THREE.Box3().setFromBufferAttribute(parts.ring.attributes.position as THREE.BufferAttribute);
  for (const g of [...parts.settings, ...parts.stones.map((s) => s.geometry)]) {
    g.computeBoundingBox();
    box.union(g.boundingBox!);
  }
  parts.settings.forEach((g) => g.dispose());
  parts.stones.forEach((s) => s.geometry.dispose());
  return box;
}

/** Photograph the piece from each view: a square image around it, from the live 3D view. */
async function shoot(views: View[], lens: number | null, box: THREE.Box3, size: number, onEach?: () => void) {
  const rt = useRuntime.getState();
  const gl = rt.gl, camera = rt.camera;
  if (!gl || !camera) throw new Error("The 3D view isn't ready yet.");
  const st = useStore.getState();
  const prevLens = st.ui.lens;
  if (lens) st.setUI({ lens });
  await frames(3);
  const shots: Shot[] = [];
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z));
  try {
    for (const v of views) {
      moveCamera({ az: v.az, el: v.el, fit: true, instant: true });
      await frames(3);
      const src = gl.domElement;
      const W = src.width, H = src.height;
      camera.updateMatrixWorld();
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const c of corners) {
        const p = c.clone().project(camera);
        const px = ((p.x + 1) / 2) * W, py = ((1 - p.y) / 2) * H;
        x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      }
      // a square round the piece, with room for the dimension lines
      const side = Math.min(Math.min(W, H), Math.max(x1 - x0, y1 - y0) * 1.45);
      const cx = THREE.MathUtils.clamp((x0 + x1) / 2, side / 2, W - side / 2);
      const cy = THREE.MathUtils.clamp((y0 + y1) / 2, side / 2, H - side / 2);
      const sx = cx - side / 2, sy = cy - side / 2;
      const out = document.createElement("canvas");
      out.width = out.height = size;
      out.getContext("2d")!.drawImage(src, sx, sy, side, side, 0, 0, size, size);
      shots.push({ canvas: out, box: { x0: (x0 - sx) / side, x1: (x1 - sx) / side, y0: (y0 - sy) / side, y1: (y1 - sy) / side } });
      onEach?.();
    }
  } finally {
    if (lens) useStore.getState().setUI({ lens: prevLens });
  }
  return shots;
}

const SETTING_NAMES: Record<SettingType, string> = { prong4: "4 prongs", prong6: "6 prongs", bezel: "Bezel", flush: "Flush (gypsy)", none: "No setting" };
const mm = (n: number, d = 1) => `${n.toFixed(d)} mm`;

interface StoneRow { qty: number; cut: string; gem: string; size: string; setting: string; each: number }

function stoneRows(design: Design, pieces: number) {
  const rows = new Map<string, StoneRow>();
  for (const s of design.stones) {
    if (s.hidden) continue;
    const cut = getCut(s.cut);
    const gem = gemById(s.gem);
    const len = s.size * cut.length;
    const size = Math.abs(cut.length - 1) < 0.02 ? mm(s.size, 2) : `${s.size.toFixed(2)} × ${len.toFixed(2)} mm`;
    const metal = s.settingMetal && s.settingMetal !== design.metal.id ? `, ${metalById(s.settingMetal).name}` : "";
    const setting = SETTING_NAMES[s.setting] + metal;
    const gemName = gem.name + (s.color ? " (custom tint)" : "");
    const cutName = CUTS.find((c) => c.id === s.cut)?.name ?? s.cut;
    const key = [cutName, gemName, size, setting].join("|");
    const n = (s.mirror ? 2 : 1) * pieces;
    const row = rows.get(key);
    if (row) row.qty += n;
    else rows.set(key, { qty: n, cut: cutName, gem: gemName, size, setting, each: caratWeight(s.cut, s.size, gem.density) });
  }
  return [...rows.values()].sort((a, b) => b.each - a.each);
}

export async function makeSpecSheet(design: Design, onProgress?: (f: number) => void): Promise<Uint8Array> {
  const kind = kindOf(design);
  const info = kindInfo(design);
  const pieces = info.pair ? 2 : 1;
  const plate = isPlateKind(kind);
  const metal = metalById(design.metal.id);
  const report = weightReport(design);
  const issues = manufacturingCheck(design);
  const box = pieceBox(design);
  onProgress?.(0.1);

  // pictures: a photo with the user's lens, and three nearly flat views with a long lens
  const rt = useRuntime.getState();
  const st = useStore.getState();
  const prev = { selected: st.selectedStone, autoRotate: st.ui.autoRotate, cam: rt.camState };
  st.select(null);
  st.setUI({ photo: true, autoRotate: false });
  let hero: Shot, ortho: Shot[];
  try {
    await frames(4);
    await new Promise((r) => setTimeout(r, 250));
    [hero] = await shoot([{ id: "three", label: "", az: 34, el: 18 }], null, box, 1000);
    onProgress?.(0.3);
    let k = 0;
    ortho = await shoot(ORTHO, 200, box, 700, () => onProgress?.(0.3 + 0.5 * (++k / ORTHO.length)));
  } finally {
    if (prev.cam) moveCamera({ az: prev.cam.az, el: prev.cam.el, dist: prev.cam.dist, instant: true });
    useStore.getState().setUI({ photo: false, autoRotate: prev.autoRotate });
    if (prev.selected) useStore.getState().select(prev.selected);
  }

  const pdf = new Pdf();
  const M = 40, CW = A4.w - 2 * M, BOTTOM = A4.h - 52;
  const ink: Gray = 0.1, soft: Gray = 0.42, rule: Gray = 0.82, accent: Gray = [0.55, 0.42, 0.2];
  let y = 0;
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  const header = () => {
    pdf.text(M, 46, "JEWELRY LAB", 9, { bold: true, color: ink });
    pdf.text(M, 57, "by Maor Shushan", 7.5, { color: soft });
    pdf.text(A4.w - M, 46, "Specification sheet", 9, { align: "right", color: ink });
    pdf.text(A4.w - M, 57, date, 7.5, { align: "right", color: soft });
    pdf.line(M, 66, A4.w - M, 66, { color: rule });
    y = 90;
  };
  const ensure = (h: number) => {
    if (y + h <= BOTTOM) return;
    pdf.addPage();
    header();
  };
  /** A section heading, kept on the same page as the first `need` points of what follows. */
  const heading = (s: string, need = 40) => {
    ensure(20 + need);
    pdf.text(M, y, s, 11.5, { bold: true, color: ink });
    pdf.line(M, y + 5, A4.w - M, y + 5, { color: rule });
    y += 20;
  };

  header();
  pdf.text(M, y + 6, design.name || info.untitled, 20, { bold: true, color: ink });
  pdf.text(M, y + 22, `${info.name}${info.pair ? " (pair)" : ""} · ${metal.name}`, 9.5, { color: soft });
  y += 38;

  // photo, and the summary beside it
  const heroImg = await pdf.addJpeg(hero.canvas);
  const HS = 228;
  pdf.image(heroImg, M, y, HS, HS);
  pdf.rect(M, y, HS, HS, { stroke: rule });
  const sx = M + HS + 18, sw = A4.w - M - sx;
  let sy = y + 10;
  pdf.text(sx, sy, "Summary", 11.5, { bold: true, color: ink });
  sy += 16;
  const s = design.shape;
  const summary: [string, string][] = [];
  if (kind === "ring") {
    const z = describeSize(s.innerDiameter);
    summary.push(["Ring size", `US ${z.us} · EU ${z.eu} · UK ${z.uk} · JP ${z.jp}`]);
    summary.push(["Inside diameter", `${mm(s.innerDiameter, 2)} (circumference ${mm(z.circumference)})`]);
  } else if (plate) {
    const p = plateOf(s);
    summary.push(["Size", `${mm(p.width)} wide × ${mm(s.innerDiameter)} tall × ${mm(p.thickness)} thick`]);
    summary.push(["Fitting", { loop: "Jump ring", bail: "Bail", post: "Ear post", hook: "French hook", none: "None" }[p.fitting] ?? p.fitting]);
  } else {
    summary.push(["Inside diameter", mm(s.innerDiameter, 1) + ((s.oval ?? 1) > 1.001 ? `, oval ×${(s.oval ?? 1).toFixed(2)}` : "")]);
  }
  summary.push(["Overall (W × H × D)", `${report.dims.x.toFixed(1)} × ${report.dims.y.toFixed(1)} × ${report.dims.z.toFixed(1)} mm`]);
  summary.push(["Metal", `${metal.name}, ${design.metal.finish} finish`]);
  summary.push(["Metal weight", `${report.grams.toFixed(2)} g${info.pair ? " for the pair" : ""}`]);
  summary.push(["Metal volume", `${Math.round(report.metalMm3)} mm³`]);
  summary.push(["Stones", report.stoneCount ? `${report.stoneCount} · ${report.carats.toFixed(2)} ct total` : "None"]);
  summary.push(["Thinnest wall", mm(report.minWall, 2) + (report.minWall < 0.795 ? " (under 0.8 mm)" : "")]);
  if (!plate) {
    summary.push(["Band at the top", `${mm(s.topWidth, 2)} wide × ${mm(s.topThickness, 2)} thick`]);
    summary.push(["Band at the bottom", `${mm(s.width, 2)} wide × ${mm(s.thickness, 2)} thick`]);
  }
  const hollow = hollowOf(s);
  summary.push(["Hollowed", hollow && kind !== "hoops" && !(plate && s.openwork?.enabled) ? `${plate ? "Back" : "Inside"}, ${mm(hollow.wall, 2)} wall` : "No"]);
  const sp = !plate && kind !== "hoops" ? splitOf(s) : null;
  if (sp) summary.push(["Split shank", `From ${Math.round(sp.from)}° to ${Math.round(sp.to)}° from the top, ${mm(sp.spread)} opening`]);
  if (s.openwork?.enabled) summary.push(["Openwork", plate ? "Pierced body" : "Pierced centrepiece"]);
  const filters = design.filters.filter((f) => f.enabled).map((f) => f.name || FILTERS[f.type]?.name || f.type);
  if (filters.length) summary.push(["Surface", filters.join(", ")]);
  if (design.inlays.length) summary.push(["Inlays", design.inlays.map((i) => inlayById(i.material).name).join(", ")]);
  const LW = 92;
  for (const [k, v] of summary) {
    const lines = wrap(v, 8.5, sw - LW);
    if (sy + lines.length * 11.5 > y + HS + 40) break;
    pdf.text(sx, sy, k, 8.5, { color: soft });
    for (const line of lines) {
      pdf.text(sx + LW, sy, line, 8.5, { color: ink });
      sy += 11.5;
    }
    sy += 2.5;
  }
  y = Math.max(y + HS, sy) + 26;

  // views with their overall dimensions
  const VS = (CW - 2 * 12) / 3;
  heading("Views", VS + 30);
  for (let k = 0; k < ORTHO.length; k++) {
    const v = ORTHO[k], shot = ortho[k];
    const x = M + k * (VS + 12);
    const img = await pdf.addJpeg(shot.canvas, 0.88);
    pdf.image(img, x, y, VS, VS);
    pdf.rect(x, y, VS, VS, { stroke: rule });
    pdf.text(x + 6, y + 13, v.label, 8.5, { bold: true, color: ink });
    const b = shot.box;
    const span = (a: "x" | "y" | "z") => box.max[a] - box.min[a];
    const L = (f: number) => x + f * VS, T = (f: number) => y + f * VS;
    const dim: Gray = [0.15, 0.32, 0.55];
    // across: under the piece
    if (v.h) {
      const yy = Math.min(T(b.y1) + 10, y + VS - 16);
      dimension(pdf, L(b.x0), yy, L(b.x1), yy, mm(span(v.h)), dim);
    }
    // up: to the right of the piece
    if (v.v) {
      const xx = Math.min(L(b.x1) + 10, x + VS - 8);
      dimension(pdf, xx, T(b.y0), xx, T(b.y1), mm(span(v.v)), dim);
    }
  }
  y += VS + 14;
  pdf.text(M, y, "Overall dimensions of the metal and stones, from the 3D model. Views are drawn with a long lens, so they are nearly flat.", 7.5, { color: soft });
  y += 26;

  // stones
  heading("Stones", 50);
  const rows = stoneRows(design, pieces);
  if (!rows.length) {
    pdf.text(M, y, "No stones.", 9, { color: ink });
    y += 22;
  } else {
    const cols = [
      { t: "Qty", w: 34, a: "right" as const },
      { t: "Cut", w: 78 },
      { t: "Gem", w: 108 },
      { t: "Size", w: 88 },
      { t: "Setting", w: 95 },
      { t: "ct each", w: 52, a: "right" as const },
      { t: "ct total", w: 60, a: "right" as const },
    ];
    const row = (cells: string[], o: { bold?: boolean; fill?: Gray }) => {
      ensure(16);
      if (o.fill !== undefined) pdf.rect(M, y - 10.5, CW, 15, { fill: o.fill });
      let x = M;
      cols.forEach((c, i) => {
        const pad = 5;
        const cell = cells[i];
        if (c.a === "right") pdf.text(x + c.w - pad, y, cell, 8.5, { bold: o.bold, color: ink, align: "right" });
        else pdf.text(x + pad, y, fit(cell, 8.5, c.w - pad * 2, o.bold), 8.5, { bold: o.bold, color: ink });
        x += c.w;
      });
      y += 15;
    };
    row(cols.map((c) => c.t), { bold: true, fill: 0.93 });
    let n = 0, ct = 0;
    rows.forEach((r, i) => {
      row([String(r.qty), r.cut, r.gem, r.size, r.setting, r.each.toFixed(3), (r.each * r.qty).toFixed(2)], { fill: i % 2 ? 0.975 : undefined });
      n += r.qty;
      ct += r.each * r.qty;
    });
    pdf.line(M, y - 10, A4.w - M, y - 10, { color: rule });
    row([String(n), "Total", "", "", "", "", ct.toFixed(2)], { bold: true });
    y += 2;
    pdf.text(M, y, `Sizes are girdle width${rows.some((r) => r.size.includes("×")) ? " × length" : ""}. Carats are estimated from the cut's volume and the gem's density.${info.pair ? " Counts cover the pair." : ""}`, 7.5, { color: soft });
    y += 26;
  }

  // weight in every metal
  {
    const colW = CW / 3;
    const list = METALS.map((m) => ({ name: m.name, g: (report.metalMm3 / 1000) * m.density }));
    const perCol = Math.ceil(list.length / 3);
    heading("Weight by metal", perCol * 13 + 20);
    list.forEach((m, i) => {
      const cx = M + Math.floor(i / perCol) * colW, cy = y + (i % perCol) * 13;
      const chosen = m.name === metal.name;
      pdf.text(cx, cy, m.name, 8.5, { color: chosen ? ink : soft, bold: chosen });
      pdf.text(cx + colW - 16, cy, `${m.g.toFixed(2)} g`, 8.5, { color: chosen ? ink : soft, bold: chosen, align: "right" });
    });
    y += perCol * 13 + 4;
    pdf.text(M, y, `Cast weight before finishing, without sprues${info.pair ? ", for the pair" : ""}.`, 7.5, { color: soft });
    y += 26;
  }

  // the automatic check
  heading("Ready to make?", 30);
  if (!issues.length) {
    y = pdf.para(M, y, "No problems found. The automatic check looks for stones that overlap or hang over an edge, too little metal under a stone, seats too close together, and prongs too thin to hold.", 8.5, CW, { color: ink }) + 18;
  } else {
    for (const it of issues) {
      const lines = wrap(it.detail, 8.5, CW - 70);
      ensure(14 + lines.length * 11.5);
      pdf.text(M, y, it.level === "error" ? "PROBLEM" : "CHECK", 7.5, { bold: true, color: it.level === "error" ? [0.7, 0.15, 0.1] : accent });
      pdf.text(M + 70, y, it.title, 9, { bold: true, color: ink });
      y += 12.5;
      for (const line of lines) {
        pdf.text(M + 70, y, line, 8.5, { color: soft });
        y += 11.5;
      }
      y += 6;
    }
    y += 10;
  }

  // notes
  heading("Notes", 5 * 20);
  for (let k = 0; k < 5; k++) {
    y += 20;
    pdf.line(M, y, A4.w - M, y, { color: rule });
  }

  // footers, now the page count is known
  const total = pdf.pageCount;
  for (let k = 0; k < total; k++) {
    pdf.goto(k);
    pdf.line(M, A4.h - 36, A4.w - M, A4.h - 36, { color: rule });
    pdf.text(M, A4.h - 24, `${design.name || info.untitled} · made with JEWELRY LAB`, 7.5, { color: soft });
    pdf.text(A4.w - M, A4.h - 24, `Page ${k + 1} of ${total}`, 7.5, { color: soft, align: "right" });
  }
  onProgress?.(1);
  return pdf.build(`${design.name || info.untitled}: specification`, "JEWELRY LAB");
}

/** Shorten a cell to fit its column. */
function fit(s: string, size: number, w: number, bold?: boolean) {
  if (textWidth(s, size, bold) <= w) return s;
  let t = s;
  while (t.length > 1 && textWidth(t + "…", size, bold) > w) t = t.slice(0, -1);
  return t + "…";
}

/** A dimension line with arrow heads and its value, from (x1, y1) to (x2, y2): level or upright. */
function dimension(pdf: Pdf, x1: number, y1: number, x2: number, y2: number, label: string, color: Gray) {
  const horiz = Math.abs(y2 - y1) < Math.abs(x2 - x1);
  const a = 4, h = 1.8;
  pdf.line(x1, y1, x2, y2, { width: 0.6, color });
  if (horiz) {
    pdf.line(x1, y1 - 4, x1, y1 + 4, { width: 0.6, color });
    pdf.line(x2, y2 - 4, x2, y2 + 4, { width: 0.6, color });
    pdf.tri([[x1, y1], [x1 + a, y1 - h], [x1 + a, y1 + h]], color);
    pdf.tri([[x2, y2], [x2 - a, y2 - h], [x2 - a, y2 + h]], color);
    const w = textWidth(label, 7.5, true);
    const cx = (x1 + x2) / 2;
    pdf.rect(cx - w / 2 - 2.5, y1 + 2, w + 5, 9.5, { fill: 1 });
    pdf.text(cx, y1 + 9.5, label, 7.5, { bold: true, color, align: "center" });
  } else {
    pdf.line(x1 - 4, y1, x1 + 4, y1, { width: 0.6, color });
    pdf.line(x2 - 4, y2, x2 + 4, y2, { width: 0.6, color });
    pdf.tri([[x1, y1], [x1 - h, y1 + a], [x1 + h, y1 + a]], color);
    pdf.tri([[x2, y2], [x2 - h, y2 - a], [x2 + h, y2 - a]], color);
    const w = textWidth(label, 7.5, true);
    const cy = (y1 + y2) / 2;
    // the value sits on a white tab across the line, kept inside the view
    const tx = Math.min(x1 - w / 2, x1);
    pdf.rect(tx - 2.5, cy - 7.5, w + 5, 10, { fill: 1 });
    pdf.text(tx, cy, label, 7.5, { bold: true, color });
  }
}
