import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { buildRing, type Resolution } from "../geometry/ring";
import { FILTERS } from "../geometry/filters";
import { FINISHES, inlayById, metalById } from "../data/materials";
import { isMobileDevice, useStore } from "../store";
import { useRuntime } from "../runtime";
import type { MetalChoice } from "../types";

export function metalMaterialProps(m: MetalChoice) {
  const preset = metalById(m.id);
  const fin = FINISHES[m.finish];
  return {
    color: new THREE.Color(m.customColor ?? preset.color),
    metalness: 1,
    roughness: fin.roughness,
    anisotropy: fin.anisotropy,
    anisotropyRotation: Math.PI / 2,
    envMapIntensity: 1,
  };
}

function toGeometry(positions: Float32Array, normals: Float32Array, index: Uint32Array) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

export function RingModel() {
  const design = useStore((s) => s.design);
  const interacting = useStore((s) => s.ui.interacting);
  const animate = useStore((s) => s.ui.animate);
  const [time, setTime] = useState(0);
  const hasAnimated = design.filters.some((f) => f.enabled && FILTERS[f.type]?.animated);
  const live = animate && hasAnimated;
  const photo = useStore((s) => s.ui.photo);
  const res: Resolution = photo ? (isMobileDevice ? "high" : "export") : interacting || live ? (isMobileDevice ? "draft" : "mobile") : isMobileDevice ? "mobile" : "normal";

  const acc = useRef(0);
  useFrame((_, dt) => {
    if (!live) return;
    acc.current += dt;
    if (acc.current > 1 / 30) {
      setTime((t) => t + acc.current);
      acc.current = 0;
    }
  });

  const build = useMemo(
    () => buildRing(design, res, time),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [design.shape, design.filters, design.inlays, res, live ? time : 0],
  );
  const geometry = useMemo(() => toGeometry(build.positions, build.normals, build.index), [build]);
  const inlayGeoms = useMemo(
    () => build.inlayMeshes.map((m) => ({ inlay: m.inlay, geometry: toGeometry(m.positions, m.normals, m.index) })),
    [build],
  );
  useEffect(() => {
    useRuntime.getState().set({ build });
  }, [build]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => inlayGeoms.forEach((g) => g.geometry.dispose()), [inlayGeoms]);

  const meshRef = useRef<THREE.Mesh>(null);
  useEffect(() => {
    useRuntime.getState().set({ ringMesh: meshRef.current });
  });

  const mat = metalMaterialProps(design.metal);
  return (
    <group>
      <mesh ref={meshRef} geometry={geometry} castShadow receiveShadow name="ring">
        <meshPhysicalMaterial {...mat} />
      </mesh>
      {inlayGeoms.map(({ inlay, geometry: g }) => {
        const p = inlayById(inlay.material);
        const color = new THREE.Color(inlay.color ?? p.color);
        return (
          <mesh key={inlay.id} geometry={g}>
            <meshPhysicalMaterial
              color={color}
              roughness={p.roughness}
              metalness={0}
              clearcoat={p.clearcoat ?? 0}
              clearcoatRoughness={0.05}
              iridescence={p.iridescence ?? 0}
              iridescenceIOR={1.6}
              iridescenceThicknessRange={[200, 900]}
              emissive={p.emissive ? color : new THREE.Color(0)}
              emissiveIntensity={p.emissive ?? 0}
            />
          </mesh>
        );
      })}
    </group>
  );
}
