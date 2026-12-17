import { useEffect, useMemo, useState } from "react";
import type * as THREE from "three";
import { sampleSurface, type RingBuild } from "../geometry/ring";
import { useRuntime } from "../runtime";
import { useStore } from "../store";
import { GEMS, METALS, gemById } from "../data/materials";
import { CUTS, caratWeight, getCut } from "../gems/cuts";
import { makeStone, uid } from "../data/presets";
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

function Inspector({ stone }: { stone: Stone }) {
  const mutate = useStore((s) => s.mutate);
  const upd = (fn: (s: Stone) => void, key?: string) =>
    mutate((d) => {
      const s = d.stones.find((x) => x.id === stone.id);
      if (s) fn(s);
    }, key ? stone.id + key : undefined);
  const gem = gemById(stone.gem);
  const ct = caratWeight(stone.cut, stone.size, gem.density);
  return (
    <div className="inspector">
      <div className="row">
        <span className="pill">{gem.name} · {stone.size.toFixed(1)} mm · ≈{ct.toFixed(2)} ct</span>
      </div>
      <div className="mini-label">Cut</div>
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
      <div className="mini-label">Gem</div>
      <Swatches items={GEMS.map((g) => ({ id: g.id, name: g.name, color: g.color }))} value={stone.gem} onChange={(id) => upd((s) => {
        s.gem = id;
        s.color = undefined;
      })} />
      <ColorPick label="Custom tint" value={stone.color ?? gem.color} onChange={(c) => upd((s) => void (s.color = c), "color")} onReset={stone.color ? () => upd((s) => void (s.color = undefined)) : undefined} />
      <Slider label="Size" value={stone.size} min={0.8} max={16} step={0.05} unit="mm" onChange={(v) => upd((s) => void (s.size = v), "size")} />
      <div className="mini-label">Setting</div>
      <div className="chips small">
        {SETTINGS.map((st) => (
          <button key={st.id} className={"chip" + (stone.setting === st.id ? " active" : "")} onClick={() => upd((s) => void (s.setting = st.id))}>
            {st.name}
          </button>
        ))}
      </div>
      <Select
        label="Setting metal"
        value={stone.settingMetal ?? ""}
        options={[{ value: "", label: "Same as ring" }, ...METALS.map((m) => ({ value: m.id, label: m.name, group: m.group }))]}
        onChange={(v) => upd((s) => void (s.settingMetal = v || null))}
      />
      <Slider label="Position around" value={Math.round(stone.u * 360)} min={0} max={360} step={1} unit="°" onChange={(v) => upd((s) => void (s.u = v / 360), "u")} />
      <Slider label="Position across" value={stone.v} min={-0.5} max={0.5} step={0.005} onChange={(v) => upd((s) => void (s.v = v), "v")} />
      <Slider label="Rotation" value={stone.rotation} min={-180} max={180} step={1} unit="°" onChange={(v) => upd((s) => void (s.rotation = v), "rot")} />
      <Slider label="Tilt" value={stone.tilt} min={-60} max={60} step={1} unit="°" onChange={(v) => upd((s) => void (s.tilt = v), "tilt")} />
      <Slider label="Height" value={stone.lift} min={-2} max={6} step={0.05} unit="mm" onChange={(v) => upd((s) => void (s.lift = v), "lift")} />
      <Toggle label="Mirror twin (symmetric)" value={stone.mirror} onChange={(v) => upd((s) => void (s.mirror = v))} />
      <div className="row">
        <button className="btn ghost" onClick={() => {
          const copy = { ...structuredClone(stone), id: uid(), u: stone.u + 0.04 };
          mutate((d) => void d.stones.push(copy));
          useStore.getState().select(copy.id);
        }}>Duplicate</button>
        <button className="btn danger" onClick={() => {
          mutate((d) => void (d.stones = d.stones.filter((s) => s.id !== stone.id)));
          useStore.getState().select(null);
        }}>Delete stone</button>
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
  return () => setAdded(stones);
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
  const rowV = plate && build ? ring * plateFaceV(build) : v;
  const table = useMemo(() => (build ? arcTable(build, rowV) : null), [build, rowV]);
  const seq: CutId[] = pattern === "single" ? [cut] : PAVE_PATTERNS.find((p) => p.id === pattern)!.cuts;
  const row = useMemo(() => {
    if (!table) return { stones: [] as Stone[], count: 0, gap };
    const total = table[table.length - 1];
    const spec = (i: number) => {
      const c = seq[i % seq.length];
      const sz = i % seq.length === 0 ? size : +(size * accent).toFixed(2);
      return { cut: c, size: sz, ...alongRow(c, sz) };
    };
    let n = count, g = gap;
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
    return { stones, count: n, gap: g };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, count, size, gap, center, rowV, setting, pattern, cut, accent, eternity, closed]);
  const markAdded = usePreview(row.stones);
  const add = () => {
    mutate((d) => void d.stones.push(...row.stones.map((s) => ({ ...s, id: uid() }))));
    markAdded();
  };
  return (
    <>
      <p className="hint">The see-through stones show where the row will go.{plate ? " On a pendant or stud the row follows the outline." : ""}</p>
      <Select label="Pattern" value={pattern} options={PAVE_PATTERNS.map((p) => ({ value: p.id, label: p.label }))} onChange={setPattern} />
      {pattern === "single" && <Select label="Cut" value={cut} options={CUTS.map((c) => ({ value: c.id, label: c.name }))} onChange={(x) => setCut(x as CutId)} />}
      {closed && <Toggle label="Full eternity (all the way around)" value={eternity} onChange={setEternity} />}
      {eternity && closed
        ? <p className="hint">{row.count} stones close the circle with {row.gap.toFixed(2)} mm between them.</p>
        : <Slider label="Stones" value={count} min={2} max={80} step={1} onChange={setCount} />}
      <Slider label="Stone size" value={size} min={0.8} max={4} step={0.05} unit="mm" onChange={setSize} hint={pattern === "single" ? undefined : "Width of the first cut in the pattern"} />
      {pattern !== "single" && <Slider label="Accent size" value={accent} min={0.5} max={1.8} step={0.01} unit="×" onChange={setAccent} hint="Width of the other cuts, relative to the first" />}
      <Slider label={eternity && closed ? "Smallest gap" : "Gap"} value={gap} min={0} max={3} step={0.05} unit="mm" onChange={setGap} />
      <Slider label="Centered at" value={center} min={0} max={360} step={1} unit="°" onChange={setCenter} />
      {plate
        ? <Slider label="From the centre" value={ring} min={0} max={0.95} step={0.01} onChange={setRing} hint="0 = the middle, 1 = the edge. Many stones close to the edge make a halo." />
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
    const dv = (size * 0.55) / perim;
    if (outward(u, v) < 0.8 || outward(u, v - dv) < 0.6 || outward(u, v + dv) < 0.6) continue;
    const p = sampleSurface(build, u, v).pos;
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
  const stones = useMemo(() => scatterStones(build, { count, min, max, spread, mixGems, seed }), [build, count, min, max, spread, mixGems, seed]);
  const markAdded = usePreview(stones);
  const add = () => {
    mutate((d) => void d.stones.push(...stones.map((s) => ({ ...s, id: uid() }))));
    markAdded();
  };
  return (
    <>
      <p className="hint">{plate ? "Stones spread over the front of the piece." : "Stones go on the outside of the band, around the top."} The see-through stones show the layout.</p>
      <Slider label="Stones" value={count} min={2} max={60} step={1} onChange={setCount} />
      <Slider label="Smallest" value={min} min={0.8} max={4} step={0.05} unit="mm" onChange={setMin} />
      <Slider label="Largest" value={max} min={0.8} max={6} step={0.05} unit="mm" onChange={setMax} />
      {!plate && <Slider label="Spread around the top" value={spread} min={20} max={360} step={5} unit="°" onChange={setSpread} />}
      <Toggle label="Rainbow mix" value={mixGems} onChange={setMixGems} />
      {stones.length < count && <p className="hint">Only {stones.length} fit without touching. {plate ? "Make them smaller or the piece bigger." : "Spread them wider or make them smaller."}</p>}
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
  const snap = useStore((s) => s.ui.snap);
  const mutate = useStore((s) => s.mutate);
  const stone = stones.find((s) => s.id === selected);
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
      </div>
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
        <Section title={`Stones (${stones.length})`} right={stones.length > 1 ? <button className="btn small danger" onClick={() => { mutate((d) => void (d.stones = [])); useStore.getState().select(null); }}>Clear all</button> : undefined}>
          <div className="stone-list">
            {stones.map((s, i) => (
              <button key={s.id} className={"stone-chip" + (s.id === selected ? " active" : "")} onClick={() => useStore.getState().select(s.id)}>
                <span className="dot" style={{ background: s.color ?? gemById(s.gem).color }} />
                {i + 1}. {CUTS.find((c) => c.id === s.cut)?.name.split(" ")[0]} {s.size.toFixed(1)}
              </button>
            ))}
          </div>
        </Section>
      )}
      {stone && (
        <Section title="Selected stone">
          <Inspector stone={stone} />
        </Section>
      )}
      <Section title="Pavé row" open={false}>
        <PaveTool />
      </Section>
      <Section title="Scatter (starry night)" open={false}>
        <ScatterTool />
      </Section>
    </div>
  );
}
