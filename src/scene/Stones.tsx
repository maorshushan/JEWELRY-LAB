import { useFrame } from "@react-three/fiber";
import { selectedGroup } from "../geometry/stoneGroups";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { sampleSurface, type RingBuild } from "../geometry/ring";
import { buildSetting, girdleHeight } from "../geometry/settings";
import { getCut } from "../gems/cuts";
import { applyGem, gemMaterial } from "../gems/gemMaterial";
import { gemById } from "../data/materials";
import { useStore } from "../store";
import { stoneMeshes, useRuntime } from "../runtime";
import type { MetalChoice, Stone } from "../types";
import { metalMaterialProps } from "./RingModel";

export function stoneMatrix(build: RingBuild, stone: Stone, twin: boolean) {
  const u = twin ? 0.5 - stone.u : stone.u;
  const { pos, nrm, tangent } = sampleSurface(build, u, stone.v);
  const y = nrm.clone();
  const x = tangent.clone().addScaledVector(y, -tangent.dot(y)).normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(pos);
  if (stone.ox || stone.oz) {
    const p = pos.clone().addScaledVector(x, (twin ? -1 : 1) * (stone.ox ?? 0)).addScaledVector(z, stone.oz ?? 0);
    m.setPosition(p);
  }
  const rot = ((twin ? -stone.rotation : stone.rotation) * Math.PI) / 180;
  const tilt = (stone.tilt * Math.PI) / 180;
  m.multiply(new THREE.Matrix4().makeRotationY(rot));
  m.multiply(new THREE.Matrix4().makeRotationZ(twin ? -tilt : tilt));
  return m;
}

function GemMesh({ stone }: { stone: Stone }) {
  const cut = getCut(stone.cut);
  const gem = gemById(stone.gem);
  const envCube = useRuntime((s) => s.envCube);
  const envRotation = useRuntime((s) => s.envRotation);
  const selected = useStore((s) => s.selectedStone === stone.id || s.picked.includes(stone.id) || (!!stone.group && selectedGroup(s.design.stones, s.selectedStone) === stone.group));
  const shader = useMemo(
    () => (cut.faceted ? gemMaterial(cut, stone.size < 2.6 ? 5 : 9) : null),
    [cut, stone.size < 2.6],
  );
  useEffect(() => () => shader?.dispose(), [shader]);
  if (shader) {
    applyGem(shader, gem, stone.color, stone.size);
    shader.uniforms.envMap.value = envCube;
    (shader.uniforms.envRot.value as THREE.Matrix3).setFromMatrix4(new THREE.Matrix4().makeRotationY(-envRotation));
  }
  useFrame(({ clock }) => {
    if (shader) shader.uniforms.highlight.value = selected ? 0.12 + 0.08 * Math.sin(clock.elapsedTime * 4) : 0;
  });
  if (shader) return <mesh geometry={cut.geometry} material={shader} />;
  const color = new THREE.Color(stone.color ?? gem.color);
  return (
    <mesh geometry={cut.geometry}>
      <meshPhysicalMaterial
        color={color}
        roughness={gem.roughness ?? 0.2}
        metalness={0}
        clearcoat={1}
        clearcoatRoughness={0.04}
        iridescence={gem.kind === "opal" ? 1 : gem.kind === "pearl" ? 0.45 : 0}
        iridescenceIOR={gem.kind === "pearl" ? 1.3 : 1.8}
        iridescenceThicknessRange={gem.kind === "pearl" ? [250, 500] : [150, 1100]}
        sheen={gem.kind === "pearl" ? 1 : 0}
        sheenColor={new THREE.Color("#fff6ee")}
        sheenRoughness={0.4}
        transmission={gem.id === "moonstone" ? 0.35 : 0}
        thickness={2}
        emissive={selected ? new THREE.Color("#c9a15c") : new THREE.Color(0)}
        emissiveIntensity={selected ? 0.25 : 0}
      />
    </mesh>
  );
}

function StoneInstance({ stone, build, twin, metal }: { stone: Stone; build: RingBuild; twin: boolean; metal: MetalChoice }) {
  const groupRef = useRef<THREE.Group>(null);
  const cut = getCut(stone.cut);
  const selected = useStore((s) => s.selectedStone === stone.id || s.picked.includes(stone.id) || (!!stone.group && selectedGroup(s.design.stones, s.selectedStone) === stone.group));
  const matrix = useMemo(() => stoneMatrix(build, stone, twin), [build, stone, twin]);
  const settingGeom = useMemo(
    () => buildSetting(stone),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stone.cut, stone.size, stone.setting, stone.lift],
  );
  useEffect(() => () => settingGeom?.dispose(), [settingGeom]);
  const gy = girdleHeight(stone, cut);
  useEffect(() => {
    const g = groupRef.current;
    if (!g) return;
    g.matrixAutoUpdate = false;
    g.matrix.copy(matrix);
    g.updateMatrixWorld(true);
  }, [matrix]);
  useEffect(() => {
    const g = groupRef.current!;
    g.userData = { stoneId: stone.id, twin };
    stoneMeshes.add(g);
    return () => {
      stoneMeshes.delete(g);
    };
  }, [stone.id, twin]);
  const settingMetal = stone.settingMetal ? { ...metal, id: stone.settingMetal, customColor: null } : metal;
  const halo = Math.max(1, cut.length) * stone.size * 0.5 + 0.9;
  return (
    <group ref={groupRef}>
      <group position={[0, gy, 0]} scale={stone.size}>
        <GemMesh stone={stone} />
      </group>
      {settingGeom && (
        <mesh geometry={settingGeom} castShadow>
          <meshPhysicalMaterial {...metalMaterialProps(settingMetal)} />
        </mesh>
      )}
      {selected && (
        <mesh position={[0, Math.max(0.15, gy + cut.crown * stone.size + 0.1), 0]} rotation-x={-Math.PI / 2} renderOrder={10}>
          <ringGeometry args={[halo, halo + 0.22, 48]} />
          <meshBasicMaterial color="#c9a15c" transparent opacity={0.9} depthTest={false} toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export function Stones() {
  const stones = useStore((s) => s.design.stones);
  const metal = useStore((s) => s.design.metal);
  const build = useRuntime((s) => s.build);
  if (!build) return null;
  return (
    <group>
      {stones.filter((s) => !s.hidden).map((s) => (
        <group key={s.id}>
          <StoneInstance stone={s} build={build} twin={false} metal={metal} />
          {s.mirror && <StoneInstance stone={s} build={build} twin metal={metal} />}
        </group>
      ))}
    </group>
  );
}

/** See-through stones a tool would add, so the row or scatter can be tuned before it's placed. */
export function PreviewStones() {
  const stones = useRuntime((s) => s.previewStones);
  const build = useRuntime((s) => s.build);
  const material = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#f3d27a", emissive: "#c99a2e", emissiveIntensity: 0.8, transparent: true, opacity: 0.7, depthWrite: false, roughness: 0.3, toneMapped: false }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  if (!stones?.length || !build) return null;
  return (
    <group>
      {stones.map((s, k) => (
        <PreviewStone key={k} stone={s} build={build} material={material} />
      ))}
    </group>
  );
}

function PreviewStone({ stone, build, material }: { stone: Stone; build: RingBuild; material: THREE.Material }) {
  const cut = getCut(stone.cut);
  const matrix = useMemo(() => stoneMatrix(build, stone, false), [build, stone]);
  const ref = useRef<THREE.Group>(null);
  useEffect(() => {
    const g = ref.current;
    if (!g) return;
    g.matrixAutoUpdate = false;
    g.matrix.copy(matrix);
    g.updateMatrixWorld(true);
  }, [matrix]);
  return (
    <group ref={ref}>
      <mesh geometry={cut.geometry} material={material} position={[0, Math.max(girdleHeight(stone, cut), 0.05), 0]} scale={stone.size} renderOrder={5} />
    </group>
  );
}

/** Thin gold lines on the band showing the row and/or column a dragged stone has snapped to. */
export function SnapGuideLines() {
  const guides = useRuntime((s) => s.snapGuides);
  const build = useRuntime((s) => s.build);
  const geoms = useMemo(() => {
    if (!guides || !build) return [];
    const lift = 0.04;
    const line = (pts: THREE.Vector3[]) => new THREE.BufferGeometry().setFromPoints(pts);
    const out: THREE.BufferGeometry[] = [];
    const at = (u: number, v: number) => {
      const { pos, nrm } = sampleSurface(build, u, v);
      return pos.addScaledVector(nrm, lift);
    };
    if (guides.v !== null) {
      const pts: THREE.Vector3[] = [];
      const n = 360;
      for (let k = 0; k <= n; k++) pts.push(at(k / n, guides.v));
      out.push(line(pts));
    }
    if (guides.u !== null) {
      // across the outside of the band only
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 60; k++) pts.push(at(guides.u, -0.22 + (0.44 * k) / 60));
      out.push(line(pts));
    }
    return out;
  }, [guides, build]);
  useEffect(() => () => geoms.forEach((g) => g.dispose()), [geoms]);
  const material = useMemo(() => new THREE.LineBasicMaterial({ color: "#d9a93c", transparent: true, opacity: 0.95, depthTest: false, toneMapped: false }), []);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <group renderOrder={20}>
      {geoms.map((g, k) => {
        const l = new THREE.Line(g, material);
        l.renderOrder = 20;
        return <primitive key={k + ":" + g.id} object={l} />;
      })}
    </group>
  );
}
