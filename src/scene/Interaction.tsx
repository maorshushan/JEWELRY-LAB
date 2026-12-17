import { useThree } from "@react-three/fiber";
import { useEffect, type RefObject } from "react";
import * as THREE from "three";
import { faceToUV } from "../geometry/ring";
import { makeStone } from "../data/presets";
import { useStore } from "../store";
import { stoneMeshes, useRuntime } from "../runtime";

/* eslint-disable @typescript-eslint/no-explicit-any */

// Pointer handling runs in the capture phase on the canvas wrapper, so a touch that
// starts on a stone never reaches the orbit controls. Works for mouse, pen and touch.
export function Interaction({ container }: { container: RefObject<HTMLDivElement | null> }) {
  const { camera, gl, controls } = useThree();
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let drag: { id: string; twin: boolean; pointer: number } | null = null;
    let down: { x: number; y: number; t: number; pointer: number } | null = null;
    let touches = 0;

    const setRay = (e: PointerEvent) => {
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
    };
    const hitStone = () => {
      const hits = raycaster.intersectObjects([...stoneMeshes], true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o && o.userData.stoneId === undefined) o = o.parent;
        if (o) return { id: o.userData.stoneId as string, twin: !!o.userData.twin, distance: h.distance };
      }
      return null;
    };
    const hitRing = () => {
      const mesh = useRuntime.getState().ringMesh;
      const build = useRuntime.getState().build;
      if (!mesh || !build) return null;
      const g = mesh.geometry as any;
      if (!g.boundsTree) g.computeBoundsTree();
      raycaster.firstHitOnly = true;
      const hits = raycaster.intersectObject(mesh, false);
      raycaster.firstHitOnly = false;
      if (!hits.length || hits[0].faceIndex == null) return null;
      return { ...faceToUV(build, hits[0].faceIndex), distance: hits[0].distance };
    };
    const setControls = (on: boolean) => {
      if (controls) (controls as any).enabled = on;
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") touches++;
      if (touches > 1) {
        // second finger: give pinch/pan back to the camera
        if (drag) {
          drag = null;
          useStore.getState().setUI({ interacting: false });
          setControls(true);
        }
        return;
      }
      if (e.button !== 0 && e.pointerType === "mouse") return;
      setRay(e);
      const st = useStore.getState();
      if (st.ui.placing) {
        const hit = hitRing();
        if (hit) {
          e.stopPropagation();
          const stone = makeStone({ u: hit.u, v: hit.v, size: 2.5, setting: "flush" });
          const last = st.design.stones.find((s) => s.id === st.selectedStone);
          if (last) Object.assign(stone, { cut: last.cut, gem: last.gem, size: last.size, setting: last.setting });
          st.mutate((d) => void d.stones.push(stone));
          st.select(stone.id);
          return;
        }
      }
      let s = hitStone();
      if (!s && e.pointerType !== "mouse") {
        // fingers are imprecise: probe a small ring of rays around the touch point
        const r = gl.domElement.getBoundingClientRect();
        for (const [dx, dy] of [[12, 0], [-12, 0], [0, 12], [0, -12], [9, 9], [-9, -9], [9, -9], [-9, 9], [20, 0], [-20, 0], [0, 20], [0, -20]]) {
          ndc.set(((e.clientX + dx - r.left) / r.width) * 2 - 1, -((e.clientY + dy - r.top) / r.height) * 2 + 1);
          raycaster.setFromCamera(ndc, camera);
          s = hitStone();
          if (s) break;
        }
        setRay(e);
      }
      if (s) {
        const r = hitRing();
        if (!r || s.distance <= r.distance + 2) {
          e.stopPropagation();
          drag = { id: s.id, twin: s.twin, pointer: e.pointerId };
          st.select(s.id);
          if (st.ui.tab !== "stones") st.setUI({ tab: "stones" });
          setControls(false);
          el.setPointerCapture?.(e.pointerId);
          el.style.cursor = "grabbing";
          return;
        }
      }
      down = { x: e.clientX, y: e.clientY, t: performance.now(), pointer: e.pointerId };
    };
    const onMove = (e: PointerEvent) => {
      if (drag && e.pointerId === drag.pointer) {
        e.stopPropagation();
        setRay(e);
        const r = hitRing();
        if (!r) return;
        const st = useStore.getState();
        if (!st.ui.interacting) st.setUI({ interacting: true });
        const id = drag.id, twin = drag.twin;
        st.mutate((d) => {
          const stone = d.stones.find((x) => x.id === id);
          if (!stone) return;
          stone.u = twin ? 0.5 - r.u : r.u;
          stone.v = r.v;
        }, "drag-" + id);
        return;
      }
      if (e.pointerType === "mouse" && !e.buttons) {
        setRay(e);
        el.style.cursor = hitStone() ? "grab" : useStore.getState().ui.placing ? "copy" : "";
      }
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") touches = Math.max(0, touches - 1);
      if (drag && e.pointerId === drag.pointer) {
        drag = null;
        useStore.getState().setUI({ interacting: false });
        setControls(true);
        el.style.cursor = "";
        return;
      }
      if (down && e.pointerId === down.pointer) {
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
        if (moved < 6 && performance.now() - down.t < 350) {
          // a tap on empty space or the band clears the stone selection
          useStore.getState().select(null);
        }
        down = null;
      }
    };
    el.addEventListener("pointerdown", onDown, true);
    el.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      el.removeEventListener("pointerdown", onDown, true);
      el.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [camera, gl, controls, container]);
  return null;
}
