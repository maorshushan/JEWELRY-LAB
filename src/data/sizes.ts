// Ring size conversions. Inner diameter (mm) is the source of truth.
// US/Canada: d = 11.63 + 0.8128 * size. EU/ISO (also used in Israel): inner circumference in mm.
// UK/AU letters and Japanese sizes follow the common jeweler charts (rounded).

export interface SizeRow {
  us: number;
  diameter: number;
  circumference: number;
  eu: number;
  uk: string;
  jp: number;
}

const UK: Record<string, string> = {
  "3": "F", "3.5": "G", "4": "H", "4.5": "I", "5": "J½", "5.5": "K½", "6": "L½", "6.5": "M½",
  "7": "O", "7.5": "P", "8": "Q", "8.5": "R", "9": "S", "9.5": "T", "10": "U", "10.5": "V",
  "11": "W½", "11.5": "X½", "12": "Y", "12.5": "Z", "13": "Z+1", "13.5": "Z+2", "14": "Z+3",
};
const JP: Record<string, number> = {
  "3": 4, "3.5": 5, "4": 7, "4.5": 8, "5": 9, "5.5": 10, "6": 12, "6.5": 13, "7": 14, "7.5": 15,
  "8": 16, "8.5": 17, "9": 18, "9.5": 19, "10": 20, "10.5": 22, "11": 23, "11.5": 24, "12": 25,
  "12.5": 26, "13": 27, "13.5": 28, "14": 29,
};

export const usToDiameter = (us: number) => 11.63 + 0.8128 * us;
export const diameterToUs = (d: number) => (d - 11.63) / 0.8128;

export const SIZE_TABLE: SizeRow[] = [];
for (let us = 3; us <= 14.001; us += 0.5) {
  const d = usToDiameter(us);
  const c = Math.PI * d;
  SIZE_TABLE.push({
    us,
    diameter: +d.toFixed(1),
    circumference: +c.toFixed(1),
    eu: Math.round(c),
    uk: UK[String(us)] ?? "",
    jp: JP[String(us)] ?? 0,
  });
}

export function nearestRow(diameter: number): SizeRow {
  let best = SIZE_TABLE[0];
  for (const r of SIZE_TABLE) if (Math.abs(r.diameter - diameter) < Math.abs(best.diameter - diameter)) best = r;
  return best;
}

export function describeSize(diameter: number) {
  const us = diameterToUs(diameter);
  const usR = Math.round(us * 4) / 4;
  const row = nearestRow(diameter);
  return {
    us: usR,
    eu: Math.round(Math.PI * diameter),
    uk: row.uk,
    jp: row.jp,
    circumference: Math.PI * diameter,
  };
}
