// A small PDF writer: A4 pages with the built-in Helvetica fonts, lines, rectangles and JPEG
// images. Enough for a printed spec sheet, without a PDF library. Coordinates are in points
// (1/72 inch) from the top left of the page.

export const A4 = { w: 595.28, h: 841.89 };

// characters outside Latin-1 that WinAnsiEncoding has, and stand-ins for ones it lacks
const WIN: Record<string, number> = { "€": 0x80, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99 };
const SUBST: Record<string, string> = { "≈": "~", "✓": "OK", "⚠": "!", "›": ">", "‹": "<", "→": "->", "←": "<-", "≥": ">=", "≤": "<=", "−": "-", "\u00a0": " " };

function winAnsi(s: string) {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (SUBST[ch] !== undefined) out += SUBST[ch];
    else if (WIN[ch] !== undefined) out += String.fromCharCode(WIN[ch]);
    else if (c < 256) out += ch;
    else out += "?";
  }
  return out;
}

const esc = (s: string) => s.replace(/[\\()]/g, (m) => "\\" + m).replace(/\r?\n/g, " ");
const num = (n: number) => (Math.round(n * 100) / 100).toString();

let measureCtx: CanvasRenderingContext2D | null = null;
/** Width of a string in points. Arial is metric-compatible with Helvetica. */
export function textWidth(s: string, size: number, bold = false) {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d")!;
  measureCtx.font = `${bold ? "bold " : ""}100px Helvetica, Arial, sans-serif`;
  return (measureCtx.measureText(winAnsi(s)).width / 100) * size;
}

export type Gray = number | [number, number, number];
const fill = (g: Gray) => (Array.isArray(g) ? `${g.map(num).join(" ")} rg` : `${num(g)} g`);
const stroke = (g: Gray) => (Array.isArray(g) ? `${g.map(num).join(" ")} RG` : `${num(g)} G`);

export class Pdf {
  private pages: string[][] = [];
  private current = 0;
  private images: { w: number; h: number; data: Uint8Array }[] = [];

  constructor() {
    this.addPage();
  }

  get pageCount() {
    return this.pages.length;
  }

  addPage() {
    this.pages.push([]);
    this.current = this.pages.length - 1;
  }

  /** Draw on an earlier page (page numbers, footers). */
  goto(k: number) {
    this.current = Math.max(0, Math.min(this.pages.length - 1, k));
  }

  private get ops() {
    return this.pages[this.current];
  }

  private y(y: number) {
    return num(A4.h - y);
  }

  /** Text with its baseline at y. align: left edge, centre or right edge at x. */
  text(x: number, y: number, s: string, size: number, o: { bold?: boolean; color?: Gray; align?: "left" | "center" | "right" } = {}) {
    let tx = x;
    if (o.align === "center") tx -= textWidth(s, size, o.bold) / 2;
    else if (o.align === "right") tx -= textWidth(s, size, o.bold);
    this.ops.push(`BT /${o.bold ? "F2" : "F1"} ${num(size)} Tf ${fill(o.color ?? 0.1)} ${num(tx)} ${this.y(y)} Td (${esc(winAnsi(s))}) Tj ET`);
  }

  /** Wrap text to a width; returns the y below the last line. */
  para(x: number, y: number, s: string, size: number, width: number, o: { bold?: boolean; color?: Gray; leading?: number } = {}) {
    const lead = o.leading ?? size * 1.35;
    for (const line of wrap(s, size, width, o.bold)) {
      this.text(x, y, line, size, o);
      y += lead;
    }
    return y;
  }

  line(x1: number, y1: number, x2: number, y2: number, o: { width?: number; color?: Gray } = {}) {
    this.ops.push(`${num(o.width ?? 0.5)} w ${stroke(o.color ?? 0.6)} ${num(x1)} ${this.y(y1)} m ${num(x2)} ${this.y(y2)} l S`);
  }

  rect(x: number, y: number, w: number, h: number, o: { fill?: Gray; stroke?: Gray; width?: number } = {}) {
    const r = `${num(x)} ${this.y(y + h)} ${num(w)} ${num(h)} re`;
    if (o.fill !== undefined && o.stroke !== undefined) this.ops.push(`${num(o.width ?? 0.5)} w ${fill(o.fill)} ${stroke(o.stroke)} ${r} B`);
    else if (o.fill !== undefined) this.ops.push(`${fill(o.fill)} ${r} f`);
    else this.ops.push(`${num(o.width ?? 0.5)} w ${stroke(o.stroke ?? 0.6)} ${r} S`);
  }

  /** A filled triangle (arrow heads). */
  tri(pts: [number, number][], color: Gray) {
    const [a, b, c] = pts;
    this.ops.push(`${fill(color)} ${num(a[0])} ${this.y(a[1])} m ${num(b[0])} ${this.y(b[1])} l ${num(c[0])} ${this.y(c[1])} l f`);
  }

  /** Add a JPEG (from a canvas) once; returns a handle for image(). */
  async addJpeg(canvas: HTMLCanvasElement, quality = 0.9) {
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Couldn't encode the image."))), "image/jpeg", quality));
    this.images.push({ w: canvas.width, h: canvas.height, data: new Uint8Array(await blob.arrayBuffer()) });
    return this.images.length - 1;
  }

  image(handle: number, x: number, y: number, w: number, h: number) {
    this.ops.push(`q ${num(w)} 0 0 ${num(h)} ${num(x)} ${this.y(y + h)} cm /Im${handle} Do Q`);
  }

  /** The finished file. */
  build(title: string, author: string): Uint8Array {
    const chunks: Uint8Array[] = [];
    let length = 0;
    const offsets: number[] = [];
    const put = (s: string | Uint8Array) => {
      const b = typeof s === "string" ? latin1(s) : s;
      chunks.push(b);
      length += b.length;
    };
    const objStart = (n: number) => {
      offsets[n] = length;
      put(`${n} 0 obj\n`);
    };
    // object numbers: 1 catalog, 2 pages, 3 F1, 4 F2, 5 info, then images, then page + content pairs
    const nImg = this.images.length;
    const firstImg = 6, firstPage = firstImg + nImg;
    const pageObj = (k: number) => firstPage + k * 2;
    put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    objStart(1);
    put("<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    objStart(2);
    put(`<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_, k) => `${pageObj(k)} 0 R`).join(" ")}] >>\nendobj\n`);
    objStart(3);
    put("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");
    objStart(4);
    put("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n");
    objStart(5);
    put(`<< /Title (${esc(winAnsi(title))}) /Author (${esc(winAnsi(author))}) /Creator (JEWELRY LAB) >>\nendobj\n`);
    this.images.forEach((im, k) => {
      objStart(firstImg + k);
      put(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n`);
      put(im.data);
      put("\nendstream\nendobj\n");
    });
    const xobjects = this.images.map((_, k) => `/Im${k} ${firstImg + k} 0 R`).join(" ");
    this.pages.forEach((ops, k) => {
      const content = ops.join("\n");
      objStart(pageObj(k));
      put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(A4.w)} ${num(A4.h)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << ${xobjects} >> >> /Contents ${pageObj(k) + 1} 0 R >>\nendobj\n`);
      objStart(pageObj(k) + 1);
      const bytes = latin1(content);
      put(`<< /Length ${bytes.length} >>\nstream\n`);
      put(bytes);
      put("\nendstream\nendobj\n");
    });
    const xref = length;
    const count = firstPage + this.pages.length * 2;
    let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (let n = 1; n < count; n++) table += `${String(offsets[n]).padStart(10, "0")} 00000 n \n`;
    put(table);
    put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(length);
    let o = 0;
    for (const c of chunks) {
      out.set(c, o);
      o += c.length;
    }
    return out;
  }
}

function latin1(s: string) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
}

/** Break text into lines no wider than `width` points. */
export function wrap(s: string, size: number, width: number, bold = false) {
  const lines: string[] = [];
  for (const para of s.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (line && textWidth(next, size, bold) > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}
