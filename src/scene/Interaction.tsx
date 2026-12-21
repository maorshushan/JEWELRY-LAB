import { useThree } from "@react-three/fiber";
import { useEffect, type RefObject } from "react";
import * as THREE from "three";
import { hitToUV, nearestUVToRay, sampleSurface } from "../geometry/ring";
import { snapStone } from "../geometry/snap";
import { groupMembers } from "../geometry/stoneGroups";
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
    /** `start` holds where every stone of the dragged stone's group began (the dragged one first). */
    type Drag = { key: string; id: string; twin: boolean; pointer: number; ox: number; oy: number; u: number; v: number; start: { id: string; u: number; v: number }[] };
    const down3 = new THREE.Vector3(0, 0, -1), up3 = new THREE.Vector3(0, 0, 1);
    const groupRay = new THREE.Raycaster();
    /** On a pendant or earring, move a point on the face by a flat offset and find it on the surface again. */
    const movedOnPlate = (build: NonNullable<ReturnType<typeof useRuntime.getState>["build"]>, u: number, v: number, delta: THREE.Vector3) => {
      const mesh = useRuntime.getState().ringMesh;
      if (!mesh) return null;
      const p = sampleSurface(build, u, v).pos.add(delta);
      const front = p.z >= 0;
      groupRay.set(new THREE.Vector3(p.x, p.y, front ? p.z + 50 : p.z - 50), front ? down3 : up3);
      const hits = groupRay.intersectObject(mesh, false);
      const h = hits.find((x) => x.faceIndex != null && x.face && (front ? x.face.normal.z > 0 : x.face.normal.z < 0)) ?? hits[0];
      return h && h.faceIndex != null ? hitToUV(build, h.faceIndex, h.point) : null;
    };
    let drag: Drag | null = null;
    let pending: { x: number; y: number } | null = null;
    let raf = 0;
    let down: { x: number; y: number; t: number; pointer: number } | null = null;
    let touches = 0;
    let stampDrag: { pointer: number; key: string } | null = null;
    /** Move the selected stamp filter to where the ray meets the piece. */
    const moveStampTo = (key: string) => {
      const hit = hitRingPoint();
      const st = useStore.getState();
      const build = useRuntime.getState().build;
      const fid = st.selectedFilter;
      if (!hit || !build || !fid) return;
      st.mutate((d) => {
        const f = d.filters.find((q) => q.id === fid);
        if (!f || f.type !== "stamp") return;
        if (build.plate && build.ctx.plate) {
          const back = f.params.side === "back";
          f.params.offsetX = +Math.max(-0.5, Math.min(0.5, ((back ? -1 : 1) * hit.point.x) / build.ctx.plate.W)).toFixed(3);
          f.params.offsetY = +Math.max(-0.5, Math.min(0.5, hit.point.y / build.ctx.plate.H)).toFixed(3);
        } else {
          f.params.angle = Math.round((((hit.u * 360) % 360) + 360) % 360);
          const j = Math.max(0, Math.min(build.NV - 1, Math.round((((hit.v % 1) + 1) % 1) * build.NV) % build.NV));
          f.params.across = +Math.max(-0.5, Math.min(0.5, build.ctx.prof[j * 2 + 1] * 0.5)).toFixed(3);
        }
      }, key);
    };

    const setRayXY = (x: number, y: number) => {
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
    };
    const setRay = (e: PointerEvent) => setRayXY(e.clientX, e.clientY);
    const uvDist = (a: { u: number; v: number }, b: { u: number; v: number }) => {
      let du = Math.abs(a.u - b.u), dv = Math.abs(a.v - b.v);
      du = Math.min(du, 1 - du);
      dv = Math.min(dv, 1 - dv);
      return du * du + dv * dv;
    };
    /** Where on the band the dragged stone should go: the hit nearest its current spot. */
    const dragTarget = (d: Drag) => {
      const mesh = useRuntime.getState().ringMesh;
      const build = useRuntime.getState().build;
      if (!mesh || !build) return null;
      const g = mesh.geometry as any;
      if (!g.boundsTree) g.computeBoundsTree();
      const hits = raycaster.intersectObject(mesh, false);
      let best: { u: number; v: number } | null = null, bestD = Infinity;
      for (const h of hits) {
        if (h.faceIndex == null || !h.face) continue;
        if (h.face.normal.dot(raycaster.ray.direction) > 0) continue; // back face
        const uv = hitToUV(build, h.faceIndex, h.point);
        const dd = uvDist(uv, d);
        if (dd < bestD) { bestD = dd; best = uv; }
      }
      // pointer slid off the band (or would jump through the hole): follow along the edge
      if (!best || bestD > 0.04) best = nearestUVToRay(build, raycaster.ray, d);
      return best;
    };
    const applyDrag = () => {
      raf = 0;
      if (!drag || !pending) return;
      setRayXY(pending.x - drag.ox, pending.y - drag.oy);
      pending = null;
      let t = dragTarget(drag);
      if (!t) return;
      const st0 = useStore.getState();
      const build = useRuntime.getState().build;
      if (build && st0.ui.snap) {
        // pull onto rows/columns; the threshold grows with the piece so it feels the same on a cuff
        const p = build.positions;
        let r = 0;
        for (let i = 0; i < p.length; i += 300) r = Math.max(r, Math.hypot(p[i], p[i + 1]));
        const moving = new Set(drag.start.map((m) => m.id));
        const snapped = snapStone(build, st0.design.stones.filter((x) => x.id === drag!.id || !moving.has(x.id)), drag.id, t.u, t.v, Math.max(0.45, r * 0.045));
        t = { u: snapped.u, v: snapped.v };
        useRuntime.getState().set({ snapGuides: snapped.guides.u === null && snapped.guides.v === null ? null : snapped.guides });
      }
      drag.u = t.u;
      drag.v = t.v;
      const { id, twin, key, start } = drag;
      const au = twin ? (((0.5 - t.u) % 1) + 1) % 1 : t.u, av = t.v;
      // the rest of the group keeps its place relative to the dragged stone
      const a0 = start[0];
      const moved = new Map<string, { u: number; v: number }>();
      if (start.length > 1 && build) {
        if (build.plate) {
          const delta = sampleSurface(build, au, av).pos.sub(sampleSurface(build, a0.u, a0.v).pos);
          for (const m of start.slice(1)) {
            const uv = movedOnPlate(build, m.u, m.v, delta);
            if (uv) moved.set(m.id, uv);
          }
        } else {
          const du = au - a0.u, dv = av - a0.v;
          for (const m of start.slice(1)) moved.set(m.id, { u: (((m.u + du) % 1) + 1) % 1, v: Math.max(-0.5, Math.min(0.5, m.v + dv)) });
        }
      }
      useStore.getState().mutate((d) => {
        for (const stone of d.stones) {
          if (stone.id === id) {
            stone.u = au;
            stone.v = av;
          } else {
            const m = moved.get(stone.id);
            if (m) { stone.u = m.u; stone.v = m.v; }
          }
        }
      }, key);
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
      return { ...hitToUV(build, hits[0].faceIndex, hits[0].point), distance: hits[0].distance };
    };
    const hitRingPoint = () => {
      const mesh = useRuntime.getState().ringMesh;
      const build = useRuntime.getState().build;
      if (!mesh || !build) return null;
      const g = mesh.geometry as any;
      if (!g.boundsTree) g.computeBoundsTree();
      raycaster.firstHitOnly = true;
      const hits = raycaster.intersectObject(mesh, false);
      raycaster.firstHitOnly = false;
      if (!hits.length || hits[0].faceIndex == null) return null;
      return { ...hitToUV(build, hits[0].faceIndex, hits[0].point), point: hits[0].point };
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
          pending = null;
          setControls(true);
        }
        return;
      }
      if (e.button !== 0 && e.pointerType === "mouse") return;
      setRay(e);
      const st = useStore.getState();
      if (st.ui.moveStamp && st.selectedFilter && hitRingPoint()) {
        e.stopPropagation();
        stampDrag = { pointer: e.pointerId, key: "gesture:stamp-" + performance.now() };
        setControls(false);
        el.setPointerCapture?.(e.pointerId);
        moveStampTo(stampDrag.key);
        return;
      }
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
          // Select several (or shift / ctrl / cmd): a tap adds the stone to the selection, or takes it out
          if (st.ui.multi || e.shiftKey || e.ctrlKey || e.metaKey) {
            st.togglePick(s.id);
            if (st.ui.tab !== "stones") st.setUI({ tab: "stones" });
            return;
          }
          const stone = st.design.stones.find((x) => x.id === s!.id);
          const build = useRuntime.getState().build;
          let ox = 0, oy = 0, u = 0, v = 0;
          if (stone && build) {
            u = s.twin ? (((0.5 - stone.u) % 1) + 1) % 1 : stone.u;
            v = stone.v;
            // keep the grab offset, so the stone doesn't jump to sit under the finger
            const c = sampleSurface(build, u, v).pos.project(camera);
            const rect = gl.domElement.getBoundingClientRect();
            ox = e.clientX - (rect.left + ((c.x + 1) / 2) * rect.width);
            oy = e.clientY - (rect.top + ((1 - c.y) / 2) * rect.height);
            if (Math.hypot(ox, oy) > 60) ox = oy = 0;
          }
          // dragging one of several picked stones moves them all
          const pickedDrag = st.picked.includes(s.id);
          const ids = pickedDrag ? st.picked : groupMembers(st.design.stones, s.id);
          const start = [s.id, ...ids.filter((x) => x !== s!.id)].map((mid) => {
            const m = st.design.stones.find((x) => x.id === mid)!;
            return { id: mid, u: m.u, v: m.v };
          });
          drag = { key: "gesture:drag-" + s.id + "-" + performance.now(), id: s.id, twin: s.twin, pointer: e.pointerId, ox, oy, u, v, start };
          if (!pickedDrag) st.select(s.id);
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
      if (stampDrag && e.pointerId === stampDrag.pointer) {
        e.stopPropagation();
        e.preventDefault();
        setRay(e);
        moveStampTo(stampDrag.key);
        return;
      }
      if (drag && e.pointerId === drag.pointer) {
        e.stopPropagation();
        e.preventDefault();
        pending = { x: e.clientX, y: e.clientY };
        if (!raf) raf = requestAnimationFrame(applyDrag);
        return;
      }
      if (e.pointerType === "mouse" && !e.buttons) {
        setRay(e);
        el.style.cursor = hitStone() ? "grab" : useStore.getState().ui.placing ? "copy" : "";
      }
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") touches = Math.max(0, touches - 1);
      if (stampDrag && e.pointerId === stampDrag.pointer) {
        stampDrag = null;
        setControls(true);
        return;
      }
      if (drag && e.pointerId === drag.pointer) {
        if (pending) applyDrag();
        drag = null;
        useRuntime.getState().set({ snapGuides: null });
        setControls(true);
        el.style.cursor = "";
        return;
      }
      if (down && e.pointerId === down.pointer) {
        const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
        if (moved < 6 && performance.now() - down.t < 350) {
          // a tap on empty space or the band clears the stone selection (not while picking several)
          if (!useStore.getState().ui.multi) useStore.getState().select(null);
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
      if (raf) cancelAnimationFrame(raf);
    };
  }, [camera, gl, controls, container]);
  return null;
}
