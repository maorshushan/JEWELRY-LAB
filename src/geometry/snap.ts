import { sampleSurface, type RingBuild } from "./ring";
import type { Stone } from "../types";

export interface SnapGuides {
  /** a line across the band at this position around it */
  u: number | null;
  /** a line around the band at this position across it */
  v: number | null;
}

const wrap = (x: number) => ((x % 1) + 1) % 1;
const du = (a: number, b: number) => {
  const d = Math.abs(wrap(a) - wrap(b));
  return Math.min(d, 1 - d);
};

/**
 * While a stone is dragged, pull it onto lines that keep a design tidy: the centre line of the
 * band, the rows and columns of the other stones (and their mirror twins), and the top and
 * bottom of the piece. Distances are measured on the surface in mm, so it feels the same on a
 * thin ring and a wide cuff.
 */
export function snapStone(build: RingBuild, stones: Stone[], id: string, u: number, v: number, threshold: number) {
  const here = sampleSurface(build, u, v).pos;
  const others = stones.filter((s) => s.id !== id);

  // rows (v): measured across the band at the stone's position around it
  const vs = [0, ...others.map((s) => s.v)];
  let bestV: number | null = null, bestVd = threshold;
  for (const c of vs) {
    if (Math.abs(c - v) > 0.25) continue;
    const d = sampleSurface(build, u, c).pos.distanceTo(here);
    if (d < bestVd) { bestVd = d; bestV = c; }
  }
  const v2 = bestV ?? v;

  // columns (u): measured around the band on the (possibly snapped) row
  const us = [0.25, 0.75];
  for (const s of others) {
    us.push(s.u);
    if (s.mirror) us.push(wrap(0.5 - s.u));
  }
  let bestU: number | null = null, bestUd = threshold;
  const here2 = sampleSurface(build, u, v2).pos;
  for (const c of us) {
    if (du(c, u) > 0.15) continue;
    const d = sampleSurface(build, c, v2).pos.distanceTo(here2);
    if (d < bestUd) { bestUd = d; bestU = wrap(c); }
  }

  const guides: SnapGuides = { u: bestU, v: bestV };
  return { u: bestU ?? u, v: v2, guides };
}
