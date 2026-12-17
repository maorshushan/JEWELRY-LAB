import { useStore } from "../store";
import { BASE_RINGS, STARTERS, baseShape } from "../data/presets";
import { Section, Slider, Toggle } from "./controls";
import { describeSize, diameterToUs, usToDiameter } from "../data/sizes";
import type { ShapeParams } from "../types";

export function ShapePanel() {
  const shape = useStore((s) => s.design.shape);
  const mutate = useStore((s) => s.mutate);
  const set = <K extends keyof ShapeParams>(k: K, v: ShapeParams[K]) =>
    mutate((d) => {
      d.shape[k] = v;
    }, "shape-" + k);
  const size = describeSize(shape.innerDiameter);
  const groups = ["Bands", "Signets", "Statement"] as const;
  return (
    <div className="panel">
      <Section title="Start from a design" open={false}>
        <div className="chips">
          {STARTERS.map((st) => (
            <button key={st.id} className="chip" onClick={() => useStore.getState().setDesign({ ...st.make(), shape: { ...st.make().shape, innerDiameter: shape.innerDiameter } })}>
              {st.name}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Base ring">
        {groups.map((g) => (
          <div key={g} className="base-group">
            <div className="mini-label">{g}</div>
            <div className="chips">
              {BASE_RINGS.filter((b) => b.group === g).map((b) => (
                <button
                  key={b.id}
                  className={"chip" + (shape.profile === b.id ? " active" : "")}
                  onClick={() =>
                    mutate((d) => {
                      d.shape = { ...baseShape(b.id, b.shape.innerDiameter ?? shape.innerDiameter), protectInner: shape.protectInner };
                    })
                  }
                >
                  {b.name}
                </button>
              ))}
            </div>
          </div>
        ))}
      </Section>
      <Section
        title="Ring size"
        right={<span className="pill">US {size.us} · EU {size.eu} · UK {size.uk || "–"}</span>}
      >
        <Slider label="US size" value={+diameterToUs(shape.innerDiameter).toFixed(2)} min={2} max={15} step={0.25} onChange={(v) => set("innerDiameter", +usToDiameter(v).toFixed(2))} />
        <Slider label="Inner diameter" value={shape.innerDiameter} min={13} max={24} step={0.05} unit="mm" onChange={(v) => set("innerDiameter", v)} />
        <button className="btn link" onClick={() => useStore.getState().setUI({ tab: "size" })}>Size chart & how to measure →</button>
      </Section>
      <Section title="Band dimensions">
        <Slider label="Width" value={shape.width} min={1} max={16} step={0.05} unit="mm" onChange={(v) => set("width", v)} />
        <Slider label="Thickness" value={shape.thickness} min={0.8} max={6} step={0.05} unit="mm" onChange={(v) => set("thickness", v)} />
        <Slider label="Top width" value={shape.topWidth} min={1} max={22} step={0.05} unit="mm" onChange={(v) => set("topWidth", v)} />
        <Slider label="Top thickness" value={shape.topThickness} min={0.8} max={9} step={0.05} unit="mm" onChange={(v) => set("topThickness", v)} />
        <Slider label="Top concentration" value={shape.topFocus} min={0.5} max={14} step={0.1} onChange={(v) => set("topFocus", v)} hint="How quickly the band grows toward the top" />
      </Section>
      <Section title="Signet face">
        <Slider label="Flat top (shave)" value={shape.flatTop} min={0} max={Math.max(0.1, shape.topThickness - 0.6)} step={0.05} unit="mm" onChange={(v) => set("flatTop", v)} />
        <Slider label="Squareness" value={shape.plateau} min={0} max={1} step={0.01} onChange={(v) => set("plateau", v)} />
      </Section>
      <Section title="Profile (cross-section)">
        <Slider label="Outer dome" value={shape.dome} min={0.08} max={2.5} step={0.01} onChange={(v) => set("dome", v)} hint="Low = flat top, 1 = round, 2 = knife edge" />
        <Slider label="Inner comfort" value={shape.innerComfort} min={0.05} max={1.2} step={0.01} onChange={(v) => set("innerComfort", v)} />
        <Slider label="Edge roundness" value={shape.edge} min={0.08} max={2} step={0.01} onChange={(v) => set("edge", v)} />
        <Slider label="Concave" value={shape.concave} min={0} max={1} step={0.01} onChange={(v) => set("concave", v)} />
        <Toggle label="Filters keep inside smooth (comfort fit)" value={shape.protectInner} onChange={(v) => set("protectInner", v)} />
      </Section>
    </div>
  );
}
