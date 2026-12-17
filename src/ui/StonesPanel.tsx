import { useState } from "react";
import { useStore } from "../store";
import { GEMS, METALS, gemById } from "../data/materials";
import { CUTS, caratWeight } from "../gems/cuts";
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

function PaveTool() {
  const mutate = useStore((s) => s.mutate);
  const [count, setCount] = useState(9);
  const [size, setSize] = useState(1.5);
  const [gap, setGap] = useState(0.25);
  const [center, setCenter] = useState(90);
  const [v, setV] = useState(0);
  const [setting, setSetting] = useState<SettingType>("flush");
  const add = () => {
    const shape = useStore.getState().design.shape;
    const circ = Math.PI * (shape.innerDiameter + shape.thickness * 2);
    const step = (size + gap) / circ;
    const group: Stone[] = [];
    for (let i = 0; i < count; i++) {
      group.push(makeStone({ size, setting, u: center / 360 + (i - (count - 1) / 2) * step, v }));
    }
    mutate((d) => void d.stones.push(...group));
  };
  return (
    <>
      <Slider label="Stones" value={count} min={2} max={80} step={1} onChange={setCount} />
      <Slider label="Stone size" value={size} min={0.8} max={4} step={0.05} unit="mm" onChange={setSize} />
      <Slider label="Gap" value={gap} min={0} max={3} step={0.05} unit="mm" onChange={setGap} />
      <Slider label="Centered at" value={center} min={0} max={360} step={1} unit="°" onChange={setCenter} />
      <Slider label="Across" value={v} min={-0.45} max={0.45} step={0.01} onChange={setV} />
      <Select label="Setting" value={setting} options={SETTINGS.map((s) => ({ value: s.id, label: s.name }))} onChange={(x) => setSetting(x as SettingType)} />
      <button className="btn primary" onClick={add}>Add pavé row</button>
    </>
  );
}

function ScatterTool() {
  const mutate = useStore((s) => s.mutate);
  const [count, setCount] = useState(14);
  const [min, setMin] = useState(1);
  const [max, setMax] = useState(2.4);
  const [mixGems, setMixGems] = useState(false);
  const add = () => {
    const rnd = mulberry32(Math.floor(Math.random() * 1e6));
    const palette = ["diamond", "sapphire", "ruby", "emerald", "tourmaline", "citrine", "amethyst"];
    const out: Stone[] = [];
    for (let i = 0; i < count; i++)
      out.push(makeStone({
        u: rnd(), v: (rnd() - 0.5) * 0.7, size: min + (max - min) * rnd() ** 2, setting: "flush",
        gem: mixGems ? palette[Math.floor(rnd() * palette.length)] : "diamond",
      }));
    mutate((d) => void d.stones.push(...out));
  };
  return (
    <>
      <Slider label="Stones" value={count} min={2} max={60} step={1} onChange={setCount} />
      <Slider label="Smallest" value={min} min={0.8} max={4} step={0.05} unit="mm" onChange={setMin} />
      <Slider label="Largest" value={max} min={0.8} max={6} step={0.05} unit="mm" onChange={setMax} />
      <Toggle label="Rainbow mix" value={mixGems} onChange={setMixGems} />
      <button className="btn primary" onClick={add}>✨ Scatter stones</button>
    </>
  );
}

export function StonesPanel() {
  const stones = useStore((s) => s.design.stones);
  const selected = useStore((s) => s.selectedStone);
  const placing = useStore((s) => s.ui.placing);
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
          {placing ? "✓ Tap the ring to place…" : "👆 Tap to place"}
        </button>
      </div>
      <p className="hint">Drag any stone on the ring to move it. Drag empty space to orbit the view, and pinch or scroll to zoom.</p>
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
