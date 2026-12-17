import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Design } from "../types";
import { showGroup } from "../export/exporters";

/**
 * "See it in your room": WebXR on Android (Chrome), AR Quick Look on iPhone and iPad.
 * The piece is placed at its real size on a table or floor; it can be shown bigger too.
 */

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export async function webXRSupported() {
  const xr = (navigator as Navigator & { xr?: { isSessionSupported(m: string): Promise<boolean> } }).xr;
  try {
    return !!xr && (await xr.isSessionSupported("immersive-ar"));
  } catch {
    return false;
  }
}

/** iOS: AR Quick Look opens from a link with rel="ar" that wraps an image. */
export function quickLookLink(href: string) {
  const a = document.createElement("a");
  a.rel = "ar";
  a.href = href;
  a.appendChild(document.createElement("img"));
  return a;
}

type XRSessionLike = XRSession;

export async function startRoomAR(design: Design, overlay: HTMLElement, zoom: number, onStatus: (s: string) => void, onEnd: () => void) {
  const xr = (navigator as Navigator & { xr: XRSystem }).xr;
  const session: XRSessionLike = await xr.requestSession("immersive-ar", {
    requiredFeatures: ["hit-test"],
    optionalFeatures: ["dom-overlay", "light-estimation"],
    domOverlay: { root: overlay },
  } as XRSessionInit);
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local");
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  await renderer.xr.setSession(session);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1));
  const camera = new THREE.PerspectiveCamera();

  // the piece in metres, standing on its lowest point
  const piece = showGroup(design, "normal");
  const holder = new THREE.Group();
  piece.scale.setScalar(0.001 * zoom);
  holder.add(piece);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  piece.position.y -= box.min.y;
  holder.visible = false;
  scene.add(holder);
  // a soft contact shadow under it
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.7, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }),
  );
  holder.add(shadow);

  const reticle = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.016, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  const viewer = await session.requestReferenceSpace("viewer");
  const hitSource = (await session.requestHitTestSource!({ space: viewer }))!;
  onStatus("Move the phone slowly to find a table or the floor, then tap to place.");

  session.addEventListener("select", () => {
    if (!reticle.visible) return;
    holder.position.setFromMatrixPosition(reticle.matrix);
    // face the viewer
    const camPos = new THREE.Vector3().setFromMatrixPosition(renderer.xr.getCamera().matrixWorld);
    holder.rotation.y = Math.atan2(camPos.x - holder.position.x, camPos.z - holder.position.z);
    holder.visible = true;
    onStatus("Placed. Tap somewhere else to move it.");
  });

  renderer.setAnimationLoop((_t, frame) => {
    if (frame) {
      const ref = renderer.xr.getReferenceSpace();
      const hits = ref ? frame.getHitTestResults(hitSource) : [];
      if (hits.length && ref) {
        const pose = hits[0].getPose(ref);
        if (pose) {
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
        }
      } else reticle.visible = false;
    }
    renderer.render(scene, camera);
  });

  const cleanup = () => {
    renderer.setAnimationLoop(null);
    hitSource.cancel();
    renderer.dispose();
    pmrem.dispose();
    onEnd();
  };
  session.addEventListener("end", cleanup);
  return { end: () => session.end().catch(() => cleanup()) };
}
