import { Info } from "./Info";
import { outlineGap } from "../geometry/outlineGap";
import { girdleHeight } from "../geometry/settings";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { sampleSurface, type RingBuild } from "../geometry/ring";
import { useRuntime } from "../runtime";
import { useStore } from "../store";
import { GEMS, METALS, gemById } from "../data/materials";
import { CUTS, caratWeight, getCut } from "../gems/cuts";
import { makeStone, uid } from "../data/presets";
import { groupMembers, selectedGroup } from "../geometry/stoneGroups";
import { ColorPick, Section, Select, Slider, Swatches, Toggle } from "./controls";
import type { CutId, SettingType, Stone } from "../types";
import { mulberry32 } from "../geometry/noise";

const SETTINGS: { id: SettingType; name: string }[] = [
  { id: "prong4", name: "4 prongs" },
  { id: "prong6", name: "6 prongs" },
  { id: "bezel", name: "Bezel" },
  { id: "flush", name: "Flush / gypsy" },
  { id: "none", name: "Bare (glued)" },
];

/** Edit the selected stone, or its whole group: positions, sizes and angles move by the same amount. */
function Inspector({ stone }: { stone: Stone }) {
  const mutate = useStore((s) => s.mutate);
  const stones = useStore((s) => s.design.stones);
  const members = groupMembers(stones, stone.id);
  const grouped = !!stone.group && members.length > 1;
  const upd = (fn: (s: Stone) => void, key?: string) =>
    mutate((d) => {
      for (const s of d.stones) if (members.includes(s.id)) fn(s);
    }, key ? stone.id + key : undefined);
  // relative edits keep the group's own variety (sizes, spacing, angles)
  const by = (k: "v" | "rotation" | "tilt" | "lift", to: number, lo: number, hi: number, key: string) => {
    const dv = to - stone[k];
    upd((s) => void (s[k] = Math.max(lo, Math.min(hi, s[k] + dv))), key);
  };
  const gem = gemById(stone.gem);
  const ct = grouped
    ? stones.filter((x) => members.includes(x.id)).reduce((a, x) => a + caratWeight(x.cut, x.size, gemById(x.gem).density) * (x.mirror ? 2 : 1), 0)
    : caratWeight(stone.cut, stone.size, gem.density);
  return (
    <div className="inspector">
      <div className="row">
        <span className="pill">{grouped ? `${stone.groupName ?? "Group"} · ${members.length} stones · ≈${ct.toFixed(2)} ct` : `${gem.name} · ${stone.size.toFixed(1)} mm · ≈${ct.toFixed(2)} ct`}</span>
        <Info id="carat" />
      </div>
      {grouped && <p className="hint">These stones were added together, so they move and change together. Ungroup them to edit one stone at a time.</p>}
      <div className="mini-label">Cut<Info id="cuts" /></div>
      <div className="chips small">
        {CUTS.map((c) => (
          <button key={c.id} className={"chip" + (stone.cut === c.id ? " active" : "")} onClick={() => upd((s) => {
            s.cut = c.id as CutId;
            if (c.id === "pearl" && !["pearl", "blackpearl"].includes(s.gem)) s.gem = "pearl";
          })}>
            {c.name}
          </button>
        ))}
      </div>
      <div className="mini-label">Gem<Info id="gems" /></div>
      <Swatches items={GEMS.map((g) => ({ id: g.id, name: g.name, color: g.color }))} value={stone.gem} onChange={(id) => upd((s) => {
        s.gem = id;
        s.color = undefined;
      })} />
      <ColorPick label="Custom tint" value={stone.color ?? gem.color} onChange={(c) => upd((s) => void (s.color = c), "color")} onReset={stone.color ? () => upd((s) => void (s.color = undefined)) : undefined} />
      <Slider info="girdle" label={grouped ? "Size (this stone; the others scale with it)" : "Size"} value={stone.size} min={0.8} max={16} step={0.05} unit="mm" onChange={(v) => {
        const r = v / stone.size;
        upd((s) => void (s.size = Math.max(0.5, Math.min(16, s.size * r))), "size");
      }} />
      <div className="mini-label">Setting<Info id="setting" /></div>
      <div className="chips small">
        {SETTINGS.map((st) => (
          <button key={st.id} className={"chip" + (stone.setting === st.id ? " active" : "")} onClick={() => upd((s) => void (s.setting = st.id))}>
            {st.name}
          </button>
        ))}
      </div>
      <Select
        label="Setting metal"
        info="setting-metal"
        value={stone.settingMetal ?? ""}
        options={[{ value: "", label: "Same as ring" }, ...METALS.map((m) => ({ value: m.id, label: m.name, group: m.group }))]}
        onChange={(v) => upd((s) => void (s.settingMetal = v || null))}
      />
      <Slider label="Position around" value={Math.round(stone.u * 360)} min={0} max={360} step={1} unit="°" onChange={(v) => {
        const du = v / 360 - stone.u;
        upd((s) => void (s.u = (((s.u + du) % 1) + 1) % 1), "u");
      }} />
      <Slider label="Position across" value={stone.v} min={-0.5} max={0.5} step={0.005} onChange={(v) => by("v", v, -0.5, 0.5, "v")} />
      <Slider label="Rotation" value={stone.rotation} min={-180} max={180} step={1} unit="°" onChange={(v) => by("rotation", v, -360, 360, "rot")} />
      <Slider label="Tilt" value={stone.tilt} min={-60} max={60} step={1} unit="°" onChange={(v) => by("tilt", v, -60, 60, "tilt")} />
      <Slider info="head" label="Height" value={stone.lift} min={-2} max={6} step={0.05} unit="mm" onChange={(v) => by("lift", v, -2, 6, "lift")} />
      <Toggle label="Mirror twin (symmetric)" value={stone.mirror} onChange={(v) => upd((s) => void (s.mirror = v))} />
      <div className="row">
        {grouped && <button className="btn ghost" onClick={() => {
          mutate((d) => {
            for (const s of d.stones) if (members.includes(s.id)) { delete s.group; delete s.groupName; }
          });
        }}>Ungroup</button>}
        <button className="btn ghost" onClick={() => {
          const g = grouped ? uid() : undefined;
          const copies = stones.filter((x) => members.includes(x.id)).map((x) => ({ ...structuredClone(x), id: uid(), u: (x.u + 0.04) % 1, ...(g ? { group: g } : {}) }));
          mutate((d) => void d.stones.push(...copies));
          useStore.getState().select(copies.find((_c, i) => stones.filter((x) => members.includes(x.id))[i].id === stone.id)?.id ?? copies[0].id);
        }}>Duplicate</button>
        <button className="btn danger" onClick={() => {
          mutate((d) => void (d.stones = d.stones.filter((s) => !members.includes(s.id))));
          useStore.getState().select(null);
        }}>{grouped ? "Delete group" : "Delete stone"}</button>
      </div>
    </div>
  );
}

/** Show a tool's stones as see-through ghosts on the ring while its section is open. */
function usePreview(stones: Stone[]) {
  // right after adding, hide the ghosts (they'd sit on the new stones) until a value changes
  const [added, setAdded] = useState<Stone[] | null>(null);
  useEffect(() => {
    useRuntime.getState().set({ previewStones: added === stones ? null : stones });
  }, [stones, added]);
  useEffect(() => () => useRuntime.getState().set({ previewStones: null }), []);
  return () => {
    setAdded(stones);
    // the new stones are a group, not one stone: drop the selection so nothing stays highlighted
    useStore.getState().select(null);
  };
}

/** Pavé patterns: the cuts repeat in this order along the row. */
const PAVE_PATTERNS: { id: string; label: string; cuts: CutId[] }[] = [
  { id: "single", label: "One cut", cuts: [] },
  { id: "round-baguette", label: "Round + baguette", cuts: ["round", "baguette"] },
  { id: "round-marquise", label: "Round + marquise", cuts: ["round", "marquise"] },
  { id: "round-pear", label: "Round + pear", cuts: ["round", "pear"] },
  { id: "round-oval", label: "Round + oval", cuts: ["round", "oval"] },
  { id: "round-round-marquise", label: "Two rounds + marquise", cuts: ["round", "round", "marquise"] },
  { id: "baguette-princess", label: "Baguette + princess", cuts: ["baguette", "princess"] },
];

/** Cumulative surface length around the piece at a fixed v, for spacing stones by real distance. */
function arcTable(build: RingBuild, v: number, N = 256) {
  const s = new Float64Array(N + 1);
  let prev = sampleSurface(build, 0, v).pos;
  for (let k = 1; k <= N; k++) {
    const p = sampleSurface(build, k / N, v).pos;
    s[k] = s[k - 1] + p.distanceTo(prev);
    prev = p;
  }
  return s;
}
const arcAt = (t: Float64Array, u: number) => {
  const N = t.length - 1, x = (((u % 1) + 1) % 1) * N, i = Math.min(N - 1, Math.floor(x));
  return t[i] + (t[i + 1] - t[i]) * (x - i);
};
const uAtArc = (t: Float64Array, len: number) => {
  const N = t.length - 1, total = t[N];
  const L = ((len % total) + total) % total;
  let lo = 0, hi = N;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (t[m] <= L) lo = m;
    else hi = m;
  }
  return (lo + (L - t[lo]) / Math.max(1e-9, t[lo + 1] - t[lo])) / N;
};
/** Elongated cuts lie along the row; returns the rotation and how much row each stone takes. */
const alongRow = (cut: CutId, size: number) => {
  const len = getCut(cut).length;
  return len > 1.05 ? { rotation: 90, extent: size * len } : { rotation: 0, extent: size };
};

function PaveTool() {
  const mutate = useStore((s) => s.mutate);
  const [count, setCount] = useState(9);
  const [size, setSize] = useState(1.5);
  const [gap, setGap] = useState(0.25);
  const [center, setCenter] = useState(90);
  const [v, setV] = useState(0);
  const [setting, setSetting] = useState<SettingType>("flush");
  const [pattern, setPattern] = useState("single");
  const [cut, setCut] = useState<CutId>("round");
  const [accent, setAccent] = useState(1);
  const [eternity, setEternity] = useState(false);
  const build = useRuntime((s) => s.build);
  const plate = !!build?.plate;
  const closed = !!build && !build.open;
  // on a plate the row follows the outline at a set distance from the centre
  const [ring, setRing] = useState(0.75);
  // keep a plate's row on the face: stones that reach the rounded rim sink into its side
  const fitRing = useMemo(() => {
    if (!plate || !build) return ring;
    const vFace = plateFaceV(build);
    const r = Math.max(size, size * accent) / 2 + 0.3; // elongated cuts lie along the row
    for (let k = ring; k > 0; k -= 0.01) {
      let ok = true;
      for (let i = 0; i < 48 && ok; i++) {
        const u = i / 48;
        const p = sampleSurface(build, u, k * vFace).pos, e = sampleSurface(build, u, vFace).pos;
        if (Math.hypot(e.x - p.x, e.y - p.y) < r) ok = false;
      }
      if (ok) return k;
    }
    return 0;
  }, [plate, build, ring, size, accent]);
  const rowV = plate && build ? fitRing * plateFaceV(build) : v;
  const table = useMemo(() => (build ? arcTable(build, rowV) : null), [build, rowV]);
  const seq: CutId[] = pattern === "single" ? [cut] : PAVE_PATTERNS.find((p) => p.id === pattern)!.cuts;
  const row = useMemo(() => {
    if (!table) return { stones: [] as Stone[], count: 0, gap, fit: 999 };
    const total = table[table.length - 1];
    const spec = (i: number) => {
      const c = seq[i % seq.length];
      const sz = i % seq.length === 0 ? size : +(size * accent).toFixed(2);
      return { cut: c, size: sz, ...alongRow(c, sz) };
    };
    let n = count, g = gap;
    // a closed loop (a plate's outline, or a whole band) only holds so many: more would overlap
    let fit = 999;
    if (closed) {
      let used = 0;
      fit = 0;
      while (fit < 400) {
        const e = spec(fit).extent + (fit ? gap : 0);
        if (used + e + gap > total) break;
        used += e;
        fit++;
      }
      fit = Math.max(1, fit);
      n = Math.min(n, fit);
    }
    if (eternity && closed) {
      // as many whole repeats of the pattern as fit, then share out what's left between the gaps
      const period = seq.reduce((a, _, i) => a + spec(i).extent + gap, 0);
      n = Math.max(seq.length, Math.floor(total / period) * seq.length);
      let used = 0;
      for (let i = 0; i < n; i++) used += spec(i).extent;
      g = (total - used) / n;
    }
    const specs = Array.from({ length: n }, (_, i) => spec(i));
    const offs: number[] = [];
    let x = 0;
    specs.forEach((sp, i) => {
      if (i) x += specs[i - 1].extent / 2 + g + sp.extent / 2;
      offs.push(x);
    });
    const mid = eternity && closed ? 0 : x / 2;
    const s0 = arcAt(table, center / 360);
    const stones = specs.map((sp, i) =>
      makeStone({ cut: sp.cut, size: sp.size, rotation: sp.rotation, setting, u: uAtArc(table, s0 + offs[i] - mid), v: rowV }),
    );
    return { stones, count: n, gap: g, fit };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, count, size, gap, center, rowV, setting, pattern, cut, accent, eternity, closed]);
  const markAdded = usePreview(row.stones);
  const add = () => {
    const g = uid();
    mutate((d) => void d.stones.push(...row.stones.map((s) => ({ ...s, id: uid(), group: g, groupName: "Pavé row" }))));
    markAdded();
  };
  return (
    <>
      <p className="hint">The see-through stones show where the row will go.{plate ? " On a pendant or stud the row follows the outline." : ""}</p>
      <Select label="Pattern" value={pattern} options={PAVE_PATTERNS.map((p) => ({ value: p.id, label: p.label }))} onChange={setPattern} />
      {pattern === "single" && <Select label="Cut" value={cut} options={CUTS.map((c) => ({ value: c.id, label: c.name }))} onChange={(x) => setCut(x as CutId)} />}
      {closed && <Toggle info="eternity" label="Full eternity (all the way around)" value={eternity} onChange={setEternity} />}
      {eternity && closed
        ? <p className="hint">{row.count} stones close the circle with {row.gap.toFixed(2)} mm between them.</p>
        : <Slider label="Stones" value={Math.min(count, row.fit)} min={1} max={Math.min(80, row.fit)} step={1} onChange={setCount} hint={closed ? `Up to ${row.fit} fit around without overlapping` : undefined} />}
      <Slider label="Stone size" value={size} min={0.8} max={4} step={0.05} unit="mm" onChange={setSize} hint={pattern === "single" ? undefined : "Width of the first cut in the pattern"} />
      {pattern !== "single" && <Slider label="Accent size" value={accent} min={0.5} max={1.8} step={0.01} unit="×" onChange={setAccent} hint="Width of the other cuts, relative to the first" />}
      <Slider label={eternity && closed ? "Smallest gap" : "Gap"} value={gap} min={0} max={3} step={0.05} unit="mm" onChange={setGap} />
      <Slider label="Centered at" value={center} min={0} max={360} step={1} unit="°" onChange={setCenter} />
      {plate
        ? <Slider label="From the centre" value={ring} min={0} max={0.95} step={0.01} onChange={setRing} hint={fitRing < ring - 0.005 ? `Held at ${fitRing.toFixed(2)} so the stones stay on the face, clear of the rim` : "0 = the middle, 1 = the edge. Many stones close to the edge make a halo."} />
        : <Slider label="Across" value={v} min={-0.45} max={0.45} step={0.01} onChange={setV} />}
      <Select label="Setting" value={setting} options={SETTINGS.map((s) => ({ value: s.id, label: s.name }))} onChange={(x) => setSetting(x as SettingType)} />
      <button className="btn primary" onClick={add}>Add pavé row{row.stones.length ? ` (${row.stones.length})` : ""}</button>
    </>
  );
}

/**
 * Starry night: stones of mixed sizes spread over the outside of the band around the top,
 * never on the sides or the inside, and never overlapping.
 */
function scatterStones(build: RingBuild | null, o: { count: number; min: number; max: number; spread: number; mixGems: boolean; seed: number }) {
  if (!build) return [];
  const rnd = mulberry32(o.seed);
  const palette = ["diamond", "sapphire", "ruby", "emerald", "tourmaline", "citrine", "amethyst"];
  const placed: { p: THREE.Vector3; r: number }[] = [];
  const out: Stone[] = [];
  // how far "across" a stone may go is decided by the surface: its centre and both edges must face outwards
  const outward = (u: number, v: number) => {
    const { nrm } = sampleSurface(build, u, v);
    const th = u * Math.PI * 2;
    return nrm.x * Math.cos(th) + nrm.y * Math.sin(th);
  };
  if (build.plate) return scatterOnPlate(build, o, rnd, palette);
  const ctxShape = build.ctx.shape;
  const perim = 2 * (Math.max(ctxShape.width, ctxShape.topWidth) + Math.max(ctxShape.thickness, ctxShape.topThickness));
  for (let i = 0, tries = 0; i < o.count && tries < o.count * 60; tries++) {
    const size = o.min + (Math.max(o.max, o.min) - o.min) * rnd() ** 2;
    const u = 0.25 + (rnd() - 0.5) * (o.spread / 360);
    const v = (rnd() - 0.5) * 0.5;
    if (outward(u, v) < 0.8) continue;
    // a sunk stone needs about 0.3 mm of metal round its girdle, at the girdle's height: the
    // surface just past it must not have dropped away over the band's edge
    const { pos: p, nrm: n0 } = sampleSurface(build, u, v);
    const dv = (size * 0.515 + 0.35) / perim;
    const drop = (w: number) => p.clone().sub(sampleSurface(build, u, w).pos).dot(n0);
    if (drop(v - dv) > 0.12 || drop(v + dv) > 0.12) continue;
    const r = size / 2;
    if (placed.some((q) => q.p.distanceTo(p) < q.r + r + 0.25)) continue;
    placed.push({ p, r });
    out.push(makeStone({ u, v, size, setting: "flush", gem: o.mixGems ? palette[Math.floor(rnd() * palette.length)] : "diamond" }));
    i++;
  }
  return out;
}

/** The front face's share of v: rows 0..faceRows of NV run from the centre to the edge. */
const plateFaceV = (b: RingBuild) => ((b.ctx.plate?.faceRows ?? b.NV / 4) / (b.NV - 1)) / 2;

/** On a pendant or stud the stones spread evenly over the front face, clear of the rounded edge. */
function scatterOnPlate(build: RingBuild, o: { count: number; min: number; max: number; mixGems: boolean }, rnd: () => number, palette: string[]) {
  const vFace = plateFaceV(build);
  const placed: { p: THREE.Vector3; r: number }[] = [];
  const out: Stone[] = [];
  for (let i = 0, tries = 0; i < o.count && tries < o.count * 80; tries++) {
    const size = o.min + (Math.max(o.max, o.min) - o.min) * rnd() ** 2;
    const u = rnd();
    const v = Math.sqrt(rnd()) * vFace * 0.97; // uniform over the area
    const { pos: p, nrm } = sampleSurface(build, u, v);
    if (nrm.z < 0.75) continue;
    // both sides of the stone must still be on the face
    const r = size / 2;
    const edge = sampleSurface(build, u, vFace).pos;
    if (Math.hypot(edge.x - p.x, edge.y - p.y) < r + 0.3) continue;
    if (placed.some((q) => q.p.distanceTo(p) < q.r + r + 0.25)) continue;
    placed.push({ p, r });
    out.push(makeStone({ u, v, size, setting: "flush", gem: o.mixGems ? palette[Math.floor(rnd() * palette.length)] : "diamond" }));
    i++;
  }
  return out;
}

/**
 * A halo: a ring of small stones following the outline of a chosen stone (round, oval, pear,
 * emerald…), one or two rows. Under a raised centre the halo stones sit in bezels lifted to just
 * below its girdle, so their cups join into the metal frame of the halo; around a sunk stone they
 * are sunk too.
 */
function HaloTool({ stone }: { stone: Stone }) {
  const mutate = useStore((s) => s.mutate);
  const [size, setSize] = useState(() => Math.round(THREE.MathUtils.clamp(stone.size * 0.16, 0.8, 1.6) * 20) / 20);
  // clear of the prongs, which stand just outside the girdle
  const [gap, setGap] = useState(() => (stone.setting === "prong4" || stone.setting === "prong6" ? Math.round((THREE.MathUtils.clamp(stone.size * 0.075, 0.28, 0.7) * 2 + 0.1) * 20) / 20 : 0.2));
  const [space, setSpace] = useState(0.12);
  const [rows, setRows] = useState(1);
  const [gem, setGem] = useState("diamond");
  const stones = useMemo(() => {
    const cut = getCut(stone.cut);
    const gyC = girdleHeight(stone, cut);
    const raised = gyC > 0.3;
    const hc = getCut("round");
    const out: Stone[] = [];
    const rot = (stone.rotation * Math.PI) / 180;
    // the centre's girdle, turned like the stone, with its outward normals
    const ring = cut.outline.map((q) => new THREE.Vector2(q.x, q.y).multiplyScalar(stone.size));
    for (let row = 0; row < rows; row++) {
      const off = gap + size / 2 + row * (size + space);
      // offset the outline outwards by `off` from every edge (mitred at corners, so an emerald's
      // corners keep their distance), then space the stones evenly along it by real length
      const ccw = ring.reduce((acc, p, i) => acc + p.x * ring[(i + 1) % ring.length].y - ring[(i + 1) % ring.length].x * p.y, 0) > 0;
      const edgeN = (i: number) => {
        const t = ring[(i + 1) % ring.length].clone().sub(ring[i]).normalize();
        return ccw ? new THREE.Vector2(t.y, -t.x) : new THREE.Vector2(-t.y, t.x);
      };
      const path = ring.map((p, i) => {
        const n1 = edgeN((i - 1 + ring.length) % ring.length), n2 = edgeN(i);
        const n = n1.clone().add(n2).normalize();
        return p.clone().addScaledVector(n, off / Math.max(0.35, n.dot(n1)));
      });
      const len: number[] = [0];
      for (let i = 1; i <= path.length; i++) len.push(len[i - 1] + path[i % path.length].distanceTo(path[i - 1]));
      const total = len[len.length - 1];
      const at = (d: number) => {
        let i = 1;
        while (len[i] < d) i++;
        const f = (d - len[i - 1]) / (len[i] - len[i - 1] || 1);
        return path[i - 1].clone().lerp(path[i % path.length], f);
      };
      // as many as fit: round a corner the straight-line distance is shorter than along the path
      let pts: THREE.Vector2[] = [];
      for (let count = Math.max(3, Math.floor(total / (size + space))); count >= 3; count--) {
        pts = Array.from({ length: count }, (_, k) => at((k / count) * total));
        if (pts.every((q, k) => q.distanceTo(pts[(k + 1) % count]) >= size + space - 0.005)) break;
      }
      for (const q of pts) {
        // into the band's plane: the centre's own turn, then its offset from the touching point
        const x = q.x * Math.cos(rot) + q.y * Math.sin(rot), z = -q.x * Math.sin(rot) + q.y * Math.cos(rot);
        const lift = raised ? Math.max(0, gyC - (hc.crown + 0.8 * -hc.bottom) * size - 0.1 - 0.05) : 0;
        out.push(makeStone({ cut: "round", size, gem, setting: raised ? "bezel" : "flush", ...(raised ? { cup: true } : {}), u: stone.u, v: stone.v, ox: (stone.ox ?? 0) + x, oz: (stone.oz ?? 0) + z, lift, tilt: stone.tilt }));
      }
    }
    return out;
  }, [stone, size, gap, space, rows, gem]);
  const markAdded = usePreview(stones);
  const add = () => {
    const g = uid();
    mutate((d) => void d.stones.push(...stones.map((s) => ({ ...s, id: uid(), group: g, groupName: "Halo" }))));
    markAdded();
  };
  return (
    <>
      <p className="hint">Small stones all round this stone, following its shape.{girdleHeight(stone, getCut(stone.cut)) > 0.3 ? " Their bezels join under it into the halo's frame." : ""}</p>
      <Slider label="Halo stone size" value={size} min={0.6} max={3} step={0.05} unit="mm" onChange={setSize} />
      <Slider label="Gap to the centre" value={gap} min={0} max={1.5} step={0.05} unit="mm" onChange={setGap} />
      <Slider label="Space between" value={space} min={0} max={1} step={0.01} unit="mm" onChange={setSpace} hint="At least 0.1 mm leaves metal between the seats" />
      <Slider label="Rows" value={rows} min={1} max={3} step={1} onChange={setRows} />
      <Select label="Halo gem" value={gem} options={GEMS.map((g) => ({ value: g.id, label: g.name }))} onChange={setGem} />
      <button className="btn primary" onClick={add}>Add halo ({stones.length})</button>
    </>
  );
}

/**
 * A flower or halo cluster: petals spaced evenly around a centre stone, pointing outwards, with
 * an optional second ring set between them. On a band the cluster is one flat head touching the
 * top; on a pendant or stud it lies on the face around the middle.
 */
function ClusterTool() {
  const mutate = useStore((s) => s.mutate);
  const build = useRuntime((s) => s.build);
  const plate = !!build?.plate;
  const [centre, setCentre] = useState<CutId | "none">("round");
  const [centreSize, setCentreSize] = useState(1.6);
  const [petals, setPetals] = useState(8);
  const [petalCut, setPetalCut] = useState<CutId>("pear");
  const [petalSize, setPetalSize] = useState(2.2);
  const [outward, setOutward] = useState(true);
  const [second, setSecond] = useState(true);
  const [secondCut, setSecondCut] = useState<CutId>("round");
  const [secondSize, setSecondSize] = useState(0.9);
  const [gap, setGap] = useState(0.15);
  const [turn, setTurn] = useState(0);
  const [u0, setU0] = useState(0.25);
  const [v0, setV0] = useState(0);
  const [settingPick, setSetting] = useState<SettingType | null>(null);
  // a pendant's face can hold them flush; on a band the head stands on prongs
  const setting: SettingType = settingPick ?? (plate ? "flush" : "prong4");
  const [gem, setGem] = useState("pinksapphire");
  const gemOk = GEMS.some((g) => g.id === gem) ? gem : "diamond";
  const stones = useMemo(() => {
    if (!build) return [] as Stone[];
    const out: Stone[] = [];
    const cR = centre === "none" ? 0 : centreSize / 2;
    const pLen = petalSize * getCut(petalCut).length;
    // where each stone's girdle lies in the plane of the flower (x along the band, z across)
    const pc = getCut(petalCut), sc = getCut(secondCut);
    const shape = (cut: typeof pc, size: number, r: number, a: number, tipOut: boolean) => {
      const R = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), T = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      return cut.outline.map((q) => R.clone().multiplyScalar(r + q.y * size * (tipOut ? 1 : -1)).addScaledVector(T, q.x * size));
    };
    const centreShape = centre === "none" ? null : shape(getCut(centre), centreSize, 0, 0, true);
    // the petals' circle: as small as keeps them clear of the centre stone and of each other
    const step = (Math.PI * 2) / petals;
    const petalsClear = (r: number) =>
      outlineGap(shape(pc, petalSize, r, 0, outward), shape(pc, petalSize, r, step, outward)) >= gap &&
      (!centreShape || outlineGap(shape(pc, petalSize, r, 0, outward), centreShape) >= gap);
    let r1 = cR + pLen / 2;
    while (!petalsClear(r1) && r1 < 40) r1 += 0.02;
    const vFace = plateFaceV(build);
    // place one stone at distance r and angle a (degrees, 0 = along the band / to the right)
    const put = (cut: CutId, size: number, r: number, a: number, flip: boolean, g: string) => {
      const ar = (a * Math.PI) / 180;
      const dx = r * Math.cos(ar), dz = r * Math.sin(ar);
      if (plate) {
        // straight on the face: u is the angle round the middle, v the distance out
        const ang = Math.atan2(dz, dx);
        const u = ((ang / (Math.PI * 2)) % 1 + 1) % 1;
        // the v whose point lies r mm from the middle of the face (searched: the face may be domed)
        const c = sampleSurface(build, u, 0).pos;
        const at = (v: number) => { const q = sampleSurface(build, u, v).pos; return Math.hypot(q.x - c.x, q.y - c.y); };
        let lo = 0, hi = vFace * 0.98;
        const want = Math.hypot(dx, dz);
        for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (at(mid) < want) lo = mid; else hi = mid; }
        const v = (lo + hi) / 2;
        out.push(makeStone({ cut, size, gem: g, setting, u, v: r ? v : 0, rotation: flip ? 180 : 0 }));
      } else {
        out.push(makeStone({ cut, size, gem: g, setting, u: u0, v: v0, ox: dx, oz: dz, rotation: 90 - a + (flip ? 180 : 0) }));
      }
    };
    if (centre !== "none") put(centre, centreSize, 0, 0, false, "diamond");
    for (let k = 0; k < petals; k++) put(petalCut, petalSize, r1, turn + (k * 360) / petals, !outward, gemOk);
    if (second) {
      // between the petals: the nearest circle where each clears both neighbouring petals by the gap
      const halfStep = 180 / petals;
      const sLen = secondSize * sc.length;
      const h = (halfStep * Math.PI) / 180;
      const clear = (r: number) => {
        const st = shape(sc, secondSize, r, h, false);
        return outlineGap(st, shape(pc, petalSize, r1, 0, outward)) >= gap && outlineGap(st, shape(pc, petalSize, r1, 2 * h, outward)) >= gap && (!centreShape || outlineGap(st, centreShape) >= gap);
      };
      let r2 = cR + gap + sLen / 2;
      while (!clear(r2) && r2 < r1 + petalSize * 2) r2 += 0.02;
      for (let k = 0; k < petals; k++) put(secondCut, secondSize, r2, turn + halfStep + (k * 360) / petals, false, "diamond");
    }
    return out;
  }, [build, plate, centre, centreSize, petals, petalCut, petalSize, outward, second, secondCut, secondSize, gap, turn, u0, v0, setting, gemOk]);
  const markAdded = usePreview(stones);
  const add = () => {
    const g = uid();
    mutate((d) => void d.stones.push(...stones.map((s) => ({ ...s, id: uid(), group: g, groupName: "Cluster" }))));
    markAdded();
  };
  const cutOpts = CUTS.map((c) => ({ value: c.id, label: c.name }));
  return (
    <>
      <p className="hint">Stones repeated around a centre, like a flower or a halo. {plate ? "It sits in the middle of the face." : "On a band it forms one flat head on top."}</p>
      <Select label="Centre stone" value={centre} options={[{ value: "none", label: "None" }, ...cutOpts]} onChange={(x) => setCentre(x as CutId | "none")} />
      {centre !== "none" && <Slider label="Centre size" value={centreSize} min={0.8} max={8} step={0.05} unit="mm" onChange={setCentreSize} />}
      <Slider label="Petals" value={petals} min={3} max={16} step={1} onChange={setPetals} hint="How many times the petal repeats around the centre" />
      <Select label="Petal cut" value={petalCut} options={cutOpts} onChange={(x) => setPetalCut(x as CutId)} />
      <Slider label="Petal size" value={petalSize} min={0.6} max={5} step={0.05} unit="mm" onChange={setPetalSize} />
      <Select label="Petal gem" value={gemOk} options={GEMS.map((g) => ({ value: g.id, label: g.name }))} onChange={setGem} />
      <Toggle label="Petals point outwards" value={outward} onChange={setOutward} />
      <Toggle label="Second ring between the petals" value={second} onChange={setSecond} />
      {second && <>
        <Select label="Second ring cut" value={secondCut} options={cutOpts} onChange={(x) => setSecondCut(x as CutId)} />
        <Slider label="Second ring size" value={secondSize} min={0.5} max={4} step={0.05} unit="mm" onChange={setSecondSize} />
      </>}
      <Slider label="Gap" value={gap} min={0} max={1.5} step={0.05} unit="mm" onChange={setGap} />
      <Slider label="Turn" value={turn} min={0} max={360 / petals} step={1} unit="°" onChange={setTurn} />
      {!plate && <>
        <Slider label="Around" value={u0 * 360} min={0} max={360} step={1} unit="°" onChange={(x) => setU0(x / 360)} hint="90° is the top" />
        <Slider label="Across" value={v0} min={-0.4} max={0.4} step={0.01} onChange={setV0} />
      </>}
      <Select label="Setting" value={setting} options={SETTINGS.map((s) => ({ value: s.id, label: s.name }))} onChange={(x) => setSetting(x as SettingType)} />
      <button className="btn primary" onClick={add}>Add cluster ({stones.length})</button>
    </>
  );
}

function ScatterTool() {
  const mutate = useStore((s) => s.mutate);
  const build = useRuntime((s) => s.build);
  const [count, setCount] = useState(14);
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(2.4);
  const [spread, setSpread] = useState(120);
  const [mixGems, setMixGems] = useState(false);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));
  const plate = !!build?.plate;
  // place as many as fit once; the slider then takes the first n, so its top is the real limit
  const all = useMemo(() => scatterStones(build, { count: 160, min, max, spread, mixGems, seed }), [build, min, max, spread, mixGems, seed]);
  const fit = Math.max(1, all.length);
  const stones = useMemo(() => all.slice(0, Math.min(count, fit)), [all, count, fit]);
  const markAdded = usePreview(stones);
  const add = () => {
    const g = uid();
    mutate((d) => void d.stones.push(...stones.map((s) => ({ ...s, id: uid(), group: g, groupName: "Scatter" }))));
    markAdded();
  };
  return (
    <>
      <p className="hint">{plate ? "Stones spread over the front of the piece." : "Stones go on the outside of the band, around the top."} The see-through stones show the layout.</p>
      <Slider label="Stones" value={Math.min(count, fit)} min={1} max={fit} step={1} onChange={setCount} hint={`Up to ${fit} fit without touching at these sizes`} />
      <Slider label="Smallest" value={min} min={0.8} max={4} step={0.05} unit="mm" onChange={setMin} />
      <Slider label="Largest" value={max} min={0.8} max={6} step={0.05} unit="mm" onChange={setMax} />
      {!plate && <Slider label="Spread around the top" value={spread} min={20} max={360} step={5} unit="°" onChange={setSpread} />}
      <Toggle label="Rainbow mix" value={mixGems} onChange={setMixGems} />
      <div className="row">
        <button className="btn ghost" onClick={() => setSeed(Math.floor(Math.random() * 1e6))}>Shuffle</button>
        <button className="btn primary" onClick={add}>Scatter stones</button>
      </div>
    </>
  );
}

export function StonesPanel() {
  const stones = useStore((s) => s.design.stones);
  const selected = useStore((s) => s.selectedStone);
  const placing = useStore((s) => s.ui.placing);
  const multi = useStore((s) => s.ui.multi);
  const picked = useStore((s) => s.picked);
  const snap = useStore((s) => s.ui.snap);
  const mutate = useStore((s) => s.mutate);
  const stone = stones.find((s) => s.id === selected);
  const selGroup = selectedGroup(stones, selected);
  return (
    <div className="panel">
      <div className="toolbar-row">
        <button className="btn primary" onClick={() => {
          const s = makeStone();
          mutate((d) => void d.stones.push(s));
          useStore.getState().select(s.id);
        }}>＋ Add stone</button>
        <button className={"btn" + (placing ? " active" : "")} onClick={() => useStore.getState().setUI({ placing: !placing })}>
          {placing ? "Tap the piece to place…" : "Tap to place"}
        </button>
        {stones.length > 1 && <button className={"btn" + (multi ? " active" : "")} onClick={() => useStore.getState().setUI({ multi: !multi, placing: false })}>
          {multi ? "Done selecting" : "Select several"}
        </button>}
      </div>
      {multi && <p className="hint">Tap stones on the piece or in the list to add them to the selection, or tap again to take them out. On a computer, shift-click does the same at any time.</p>}
      <p className="hint">Drag any stone to move it. Drag empty space to orbit the view, and pinch or scroll to zoom.</p>
      <Toggle
        label="Snap stones into line"
        value={snap}
        onChange={(v) => {
          localStorage.setItem("jl.snap", v ? "1" : "0");
          useStore.getState().setUI({ snap: v });
        }}
      />
      {stones.length > 0 && (
        <Section info="stone-anatomy" title={`Stones (${stones.length})`} right={stones.length > 1 ? <button className="btn small danger" onClick={() => { mutate((d) => void (d.stones = [])); useStore.getState().select(null); }}>Clear all</button> : undefined}>
          <div className="stone-list">
            {stones.map((s, i) => {
              // a group shows as one chip, where its first stone is
              if (s.group && stones.findIndex((x) => x.group === s.group) !== i) return null;
              const n = s.group ? stones.filter((x) => x.group === s.group).length : 1;
              const active = s.id === selected || (!!s.group && s.group === selGroup);
              return (
                <button key={s.id} className={"stone-chip" + (active || picked.includes(s.id) ? " active" : "")} onClick={(e) => {
                  const st = useStore.getState();
                  if (multi || e.shiftKey || e.metaKey || e.ctrlKey) st.togglePick(s.id);
                  else st.select(s.id);
                }}>
                  <span className="dot" style={{ background: s.color ?? gemById(s.gem).color }} />
                  {s.group && n > 1 ? `${s.groupName ?? "Group"} · ${n}` : `${i + 1}. ${CUTS.find((c) => c.id === s.cut)?.name.split(" ")[0]} ${s.size.toFixed(1)}`}
                </button>
              );
            })}
          </div>
        </Section>
      )}
      {picked.length > 0 && (
        <Section title={`${picked.length} stone${picked.length === 1 ? "" : "s"} selected`}>
          <p className="hint">Group them to move, change and delete them together, like a pavé row or a cluster.</p>
          <div className="row">
            <button className="btn primary" disabled={picked.length < 2} onClick={() => {
              const g = uid();
              const ids = picked;
              mutate((d) => {
                for (const s of d.stones) if (ids.includes(s.id)) { s.group = g; s.groupName = "Group"; }
              });
              useStore.getState().setUI({ multi: false });
              useStore.getState().select(ids[0]);
            }}>Group them</button>
            <button className="btn danger" onClick={() => {
              const ids = picked;
              mutate((d) => void (d.stones = d.stones.filter((s) => !ids.includes(s.id))));
              useStore.getState().select(null);
            }}>Delete</button>
            <button className="btn ghost" onClick={() => {
              useStore.getState().select(null);
              useStore.getState().setUI({ multi: false });
            }}>Clear</button>
          </div>
        </Section>
      )}
      {stone && (
        <Section title={selGroup && groupMembers(stones, selected).length > 1 ? "Selected group" : "Selected stone"}>
          <Inspector stone={stone} />
        </Section>
      )}
      {stone && !(selGroup && groupMembers(stones, selected).length > 1) && (
        <Section info="halo" title="Halo around this stone" open={false}>
          <HaloTool key={stone.id} stone={stone} />
        </Section>
      )}
      <Section info="pave" title="Pavé row" open={false}>
        <PaveTool />
      </Section>
      <Section info="cluster" title="Cluster (flower, halo)" open={false}>
        <ClusterTool />
      </Section>
      <Section info="scatter" title="Scatter (starry night)" open={false}>
        <ScatterTool />
      </Section>
    </div>
  );
}
