import { isPlateKind, kindOf } from "../data/kinds";
import { useStore } from "../store";
import { FINISHES, INLAYS, INLAY_GROUPS, METALS, inlayById, metalById } from "../data/materials";
import { inlayFinish } from "../scene/inlayMaterial";
import { ENVS } from "../runtime";
import { ColorPick, Section, Slider, Swatches, Toggle } from "./controls";
import { uid } from "../data/presets";
import type { Inlay } from "../types";

function InlayEditor({ inlay }: { inlay: Inlay }) {
  const mutate = useStore((s) => s.mutate);
  const upd = (fn: (x: Inlay) => void, key?: string) =>
    mutate((d) => {
      const x = d.inlays.find((q) => q.id === inlay.id);
      if (x) fn(x);
    }, key ? inlay.id + key : undefined);
  const band = useStore((s) => s.design.metal);
  const preset = inlayById(inlay.material);
  const finish = inlayFinish(inlay, band);
  return (
    <div className="inlay-card">
      {INLAY_GROUPS.map((g) => (
        <div key={g}>
          <div className="mini-label">{g}</div>
          <Swatches
            items={INLAYS.filter((m) => m.group === g).map((m) => ({ id: m.id, name: m.name, color: m.color }))}
            value={inlay.material}
            onChange={(id) => upd((x) => { x.material = id; x.color = undefined; })}
          />
        </div>
      ))}
      {preset.metal && (
        <>
          <div className="mini-label">Inlay finish</div>
          <div className="chips">
            {(Object.keys(FINISHES) as (keyof typeof FINISHES)[]).map((k) => (
              <button key={k} className={"chip" + (finish === k ? " active" : "")} onClick={() => upd((x) => void (x.finish = k))}>
                {FINISHES[k].label}
              </button>
            ))}
          </div>
        </>
      )}
      <ColorPick label={preset.pattern ? "Tint" : "Custom color"} value={inlay.color ?? preset.color} onChange={(c) => upd((x) => void (x.color = c), "c")} onReset={inlay.color ? () => upd((x) => void (x.color = undefined)) : undefined} />
      <Slider label="Channel width" value={inlay.width} min={0.05} max={0.95} step={0.01} onChange={(v) => upd((x) => void (x.width = v), "w")} />
      <Slider label="Position across" value={inlay.center} min={-0.45} max={0.45} step={0.01} onChange={(v) => upd((x) => void (x.center = v), "ce")} />
      <Slider label="Depth" value={inlay.depth} min={0.1} max={1.5} step={0.02} unit="mm" onChange={(v) => upd((x) => void (x.depth = v), "d")} />
      <Slider label="Arc center" value={inlay.arcCenter} min={0} max={360} step={1} unit="°" onChange={(v) => upd((x) => void (x.arcCenter = v), "ac")} />
      <Slider label="Arc length" value={inlay.arcSpan} min={10} max={360} step={1} unit="°" onChange={(v) => upd((x) => void (x.arcSpan = v), "as")} />
      <button className="btn danger" onClick={() => mutate((d) => void (d.inlays = d.inlays.filter((q) => q.id !== inlay.id)))}>Remove inlay</button>
    </div>
  );
}

export function MaterialPanel() {
  const metal = useStore((s) => s.design.metal);
  const inlays = useStore((s) => s.design.inlays);
  const ui = useStore((s) => s.ui);
  const plate = useStore((s) => isPlateKind(kindOf(s.design)));
  const mutate = useStore((s) => s.mutate);
  const preset = metalById(metal.id);
  const groups = [...new Set(METALS.map((m) => m.group))];
  return (
    <div className="panel">
      <Section title="Metal">
        {groups.map((g) => (
          <div key={g}>
            <div className="mini-label">{g}</div>
            <Swatches
              items={METALS.filter((m) => m.group === g).map((m) => ({ id: m.id, name: m.name, color: m.color, sub: `${m.density} g/cm³` }))}
              value={metal.id}
              onChange={(id) => mutate((d) => { d.metal.id = id; d.metal.customColor = null; })}
            />
          </div>
        ))}
        <ColorPick
          label="Custom tint (plating, anodized titanium…)"
          value={metal.customColor ?? preset.color}
          onChange={(c) => mutate((d) => void (d.metal.customColor = c), "metal-color")}
          onReset={metal.customColor ? () => mutate((d) => void (d.metal.customColor = null)) : undefined}
        />
      </Section>
      <Section title="Finish">
        <div className="chips">
          {(Object.keys(FINISHES) as (keyof typeof FINISHES)[]).map((k) => (
            <button key={k} className={"chip" + (metal.finish === k ? " active" : "")} onClick={() => mutate((d) => void (d.metal.finish = k))}>
              {FINISHES[k].label}
            </button>
          ))}
        </div>
      </Section>
      {!plate && <Section title={`Inlays (${inlays.length})`} right={
        <button className="btn small primary" onClick={() => mutate((d) => void d.inlays.push({ id: uid(), material: "opal", center: 0, width: 0.45, depth: 0.5, arcCenter: 90, arcSpan: 360 }))}>＋ Add</button>
      }>
        {!inlays.length && <p className="empty">Inlay a channel of opal, wood, enamel, glow resin or a contrasting metal into the band.</p>}
        {inlays.map((i) => <InlayEditor key={i.id} inlay={i} />)}
      </Section>}
      <Section title="Studio lighting">
        <div className="chips">
          {ENVS.map((e) => (
            <button key={e.id} className={"chip" + (ui.envId === e.id ? " active" : "")} onClick={() => useStore.getState().setUI({ envId: e.id })}>
              <span className="dot" style={{ background: e.background }} /> {e.name}
            </button>
          ))}
        </div>
        <Slider label="Sparkle glow" value={ui.sparkle} min={0} max={2.5} step={0.05} onChange={(v) => useStore.getState().setUI({ sparkle: v })} />
        <Toggle label="Turntable (auto-rotate)" value={ui.autoRotate} onChange={(v) => useStore.getState().setUI({ autoRotate: v })} />
      </Section>
    </div>
  );
}
