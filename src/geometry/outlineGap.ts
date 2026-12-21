import * as THREE from "three";

const seg = new THREE.Line3();
const tmp = new THREE.Vector3();

/** Closest distance between two closed outlines (polylines of points), 0 when they cross. */
export function outlineGap(a: THREE.Vector3[], b: THREE.Vector3[]) {
  let best = Infinity;
  const pass = (p: THREE.Vector3[], q: THREE.Vector3[]) => {
    for (let j = 0; j < q.length; j++) {
      seg.set(q[j], q[(j + 1) % q.length]);
      for (const v of p) best = Math.min(best, seg.closestPointToPoint(v, true, tmp).distanceTo(v));
    }
  };
  pass(a, b);
  pass(b, a);
  return best;
}
