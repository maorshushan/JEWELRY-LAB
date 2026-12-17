// The JEWELRY LAB file (.jlab): one piece as plain, readable JSON.
// See docs/file-format.md for the full description.
import type { Design, Kind } from "../types";
import { KINDS, kindInfo, kindOf } from "../data/kinds";
import { blankDesign, uid } from "../data/presets";
import { putProject, type Project } from "./projects";

export const FILE_EXT = ".jlab";
export const FILE_MIME = "application/vnd.jewelrylab+json";
export const FORMAT_ID = "jewelry-lab/piece";
export const FORMAT_VERSION = 1;

export interface PieceFile {
  format: typeof FORMAT_ID;
  version: number;
  app: { name: "JEWELRY LAB"; url: string };
  savedAt: string; // ISO 8601
  piece: {
    type: Kind;
    name: string;
    design: Design;
    thumbnail?: string | null; // small JPEG data URL, optional
  };
}

export function pieceFile(design: Design, thumbnail?: string | null): PieceFile {
  return {
    format: FORMAT_ID,
    version: FORMAT_VERSION,
    app: { name: "JEWELRY LAB", url: "https://jewelrylab.maorshushan.com" },
    savedAt: new Date().toISOString(),
    piece: { type: kindOf(design), name: design.name || kindInfo(design).untitled, design, thumbnail: thumbnail ?? null },
  };
}

export function fileName(design: Design) {
  const base = (design.name || kindInfo(design).untitled).trim().replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ") || kindInfo(design).noun;
  return base + FILE_EXT;
}

/** Download the design as a .jlab file. */
export function downloadPiece(design: Design, thumbnail?: string | null) {
  const text = JSON.stringify(pieceFile(design, thumbnail), null, 2);
  const blob = new Blob([text], { type: FILE_MIME });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName(design);
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Fill in anything a file from an older or newer version leaves out, so the editor always gets a complete design. */
export function normalizeDesign(raw: unknown, type?: unknown): Design {
  if (!isObj(raw) || !isObj(raw.shape)) throw new Error("This file has no jewelry design in it.");
  const d = raw as Partial<Design>;
  const kind: Kind = d.kind && d.kind in KINDS ? d.kind : typeof type === "string" && type in KINDS ? (type as Kind) : "ring";
  const base = blankDesign(kind);
  return {
    ...base,
    ...d,
    kind,
    name: typeof d.name === "string" ? d.name : base.name,
    shape: { ...base.shape, ...(d.shape as object) },
    metal: { ...base.metal, ...(isObj(d.metal) ? d.metal : {}) },
    filters: Array.isArray(d.filters) ? d.filters : [],
    stones: Array.isArray(d.stones) ? d.stones : [],
    inlays: Array.isArray(d.inlays) ? d.inlays : [],
  };
}

/** Read a .jlab file. Also accepts a bare design object (for hand-written or older files). */
export function parsePiece(text: string): { design: Design; thumbnail: string | null } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This file isn't valid JSON.");
  }
  if (isObj(data) && data.format === FORMAT_ID) {
    if (typeof data.version === "number" && data.version > FORMAT_VERSION) {
      console.warn(`JEWELRY LAB file version ${data.version} is newer than this app (${FORMAT_VERSION}); reading what it can.`);
    }
    const piece = isObj(data.piece) ? data.piece : {};
    const design = normalizeDesign(piece.design, piece.type);
    if (typeof piece.name === "string" && piece.name) design.name = piece.name;
    const thumb = typeof piece.thumbnail === "string" && piece.thumbnail.startsWith("data:image/") ? piece.thumbnail : null;
    return { design, thumbnail: thumb };
  }
  if (isObj(data) && data.app === "ring-studio") throw new Error("This is a backup file. Use Restore on the home page.");
  return { design: normalizeDesign(data), thumbnail: null };
}

export const isPieceFile = (f: File) => f.name.toLowerCase().endsWith(FILE_EXT) || f.type === FILE_MIME;

/** Import a .jlab file as a new piece in the browser's library. */
export async function importPieceFile(f: File, collectionId: string | null = null): Promise<Project> {
  const { design, thumbnail } = parsePiece(await f.text());
  const now = Date.now();
  const p: Project = { id: uid(), name: design.name || kindInfo(design).untitled, collectionId, design, thumbnail, createdAt: now, updatedAt: now };
  await putProject(p);
  return p;
}
