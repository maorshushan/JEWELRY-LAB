import * as THREE from "three";

/**
 * A photo-studio sweep (cyclorama): a floor that curves smoothly up into a back wall,
 * so there is no horizon line. Built in its own frame: floor at y = 0 running toward +z
 * (the camera side), the curve and wall behind the piece at -z. Turn it with
 * `sweepRotation` so the wall always stands behind the piece as seen from the camera.
 */
export function sweepGeometry({ back = 70, radius = 110, height = 600, front = 600, halfWidth = 700 } = {}) {
  const prof: [number, number][] = []; // (z, y)
  prof.push([front, 0], [front * 0.5, 0], [0, 0], [-back * 0.5, 0], [-back, 0]);
  const arcSteps = 40;
  for (let k = 1; k <= arcSteps; k++) {
    const t = (k / arcSteps) * (Math.PI / 2);
    prof.push([-back - radius * Math.sin(t), radius - radius * Math.cos(t)]);
  }
  prof.push([-back - radius, radius + (height - radius) * 0.5], [-back - radius, height]);
  const xs = [-halfWidth, -halfWidth * 0.5, 0, halfWidth * 0.5, halfWidth];
  const pos: number[] = [];
  for (const [z, y] of prof) for (const x of xs) pos.push(x, y, z);
  const idx: number[] = [];
  const W = xs.length;
  for (let i = 0; i < prof.length - 1; i++)
    for (let j = 0; j < W - 1; j++) {
      const a = i * W + j, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, b, c, b, d, c); // faces up on the floor and toward +z on the wall
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Y rotation that puts the sweep's wall on the far side of the piece from the camera. */
export function sweepRotation(camera: THREE.Vector3, target = new THREE.Vector3()) {
  return Math.atan2(camera.x - target.x, camera.z - target.z);
}
