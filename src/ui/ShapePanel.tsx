import { useStore } from "../store";
import { STARTERS, baseShape, basesFor } from "../data/presets";
import { KINDS, isPlateKind, kindOf } from "../data/kinds";
import { fittingProblem, openworkPiecesOf, plateOf } from "../geometry/plate";
import { Section, Slider, TextInput, Toggle } from "./controls";
import { describeSize, diameterToUs, usToDiameter } from "../data/sizes";
import { openworkOf } from "../geometry/openwork";
import { StampSourceControl } from "./StampSource";
import type { Fitting, HollowParams, OpenFrame, OpenMotif, OpenworkParams, Outline, PlateParams, ShapeParams , SplitParams } from "../types";
import { useMemo } from "react";
import { HOLLOW_DEFAULT } from "../geometry/hollow";
import { buildRing, meshVolume } from "../geometry/ring";
import { metalById } from "../data/materials";
import { kindInfo } from "../data/kinds";
import { useDebounced } from "./ExportPanel";
import type { Design } from "../types";

const SPLIT_DEFAULT: SplitParams = { enabled: false, from: 75, to: 14, spread: 1.6, strand: 0.55 };

/** Split shank: the band divides into two strands on both shoulders and joins again under the top. */
function SplitControls() {
  const mutate = useStore((s) => s.mutate);
  const sp = { ...SPLIT_DEFAULT, ...useStore((s) => s.design.shape.split) };
  const blocked = useStore((s) => !!(s.design.shape.openwork?.enabled && s.design.shape.openwork.cutBand));
  const set = (patch: Partial<SplitParams>, key?: string) => mutate((d) => { d.shape.split = { ...SPLIT_DEFAULT, ...d.shape.split, ...patch }; }, key ? "split-" + key : undefined);
  return (
    <Section info="split-shank" title="Split shank" open={sp.enabled}>
      <Toggle label="Split the band on the shoulders" value={sp.enabled} onChange={(v) => set({ enabled: v })} />
      {blocked && sp.enabled && <p className="hint">The openwork opens the band under it, so the split is off. Turn off Openwork › Open the band to use both.</p>}
      {sp.enabled && <>
        <Slider label="Starts at" value={sp.from} min={30} max={170} step={1} unit="°" onChange={(v) => set({ from: v, to: Math.min(sp.to, v - 10) }, "from")} hint="Degrees from the top, on both sides" />
        <Slider label="Joins again at" value={sp.to} min={0} max={sp.from - 10} step={1} unit="°" onChange={(v) => set({ to: v }, "to")} hint="0 = right at the top; more leaves the top whole for a head" />
        <Slider label="Opening" value={sp.spread} min={0.3} max={8} step={0.05} unit="mm" onChange={(v) => set({ spread: v }, "spread")} hint="Space between the strands at their widest" />
        <Slider label="Strand width" value={Math.round(sp.strand * 100)} min={25} max={75} step={1} unit="%" onChange={(v) => set({ strand: v / 100 }, "strand")} hint="Of the band's width" />
      </>}
    </Section>
  );
}

/** Metal in the body (band or plate) alone, mm³. */
function bodyVolume(d: Design) {
  const b = buildRing(d, "normal");
  return Math.abs(meshVolume(b.positions, b.index));
}

function HollowControls({ plate }: { plate: boolean }) {
  const mutate = useStore((s) => s.mutate);
  const design = useStore((s) => s.design);
  const h = { ...HOLLOW_DEFAULT, ...design.shape.hollow };
  const set = (patch: Partial<HollowParams>, key?: string) => mutate((d) => { d.shape.hollow = { ...HOLLOW_DEFAULT, ...d.shape.hollow, ...patch }; }, key ? "hollow-" + key : undefined);
  const settled = useDebounced(design, 500);
  const saving = useMemo(() => {
    if (!settled.shape.hollow?.enabled) return null;
    const hollow = bodyVolume(settled);
    const solid = bodyVolume({ ...settled, shape: { ...settled.shape, hollow: { ...HOLLOW_DEFAULT, ...settled.shape.hollow, enabled: false } } });
    const pieces = kindInfo(settled).pair ? 2 : 1;
    const metal = metalById(settled.metal.id);
    return { grams: ((solid - hollow) / 1000) * metal.density * pieces, pct: solid > 0 ? (100 * (solid - hollow)) / solid : 0, metal: metal.name, pair: pieces > 1 };
  }, [settled]);
  return (
    <Section info="hollowing" title={plate ? "Hollow back" : "Hollow inside"} open={h.enabled}>
      <Toggle label={plate ? "Hollow out the back to save metal" : "Hollow out the inside to save metal"} value={h.enabled} onChange={(v) => set({ enabled: v })} />
      {h.enabled && <>
        <Slider info="wall-thickness" label="Wall" value={h.wall} min={0.5} max={2} step={0.05} unit="mm" onChange={(v) => set({ wall: v }, "wall")} hint={plate ? "Metal left behind the front, and the width of the rim round the edge" : "Metal left under the outside, and the width of the rails along both edges"} />
        {saving && (saving.grams > 0.005
          ? <p className="hint">Saves about <b>{saving.grams.toFixed(2)} g</b> of {saving.metal}{saving.pair ? " for the pair" : ""} ({saving.pct.toFixed(0)}% of the {plate ? "body" : "band"}).</p>
          : <p className="hint">{plate ? "The piece is too thin or too small to hollow with this wall." : "The band is too thin or too narrow to hollow with this wall: it needs to be thicker than the wall and wider than two rails."}</p>)}
        <p className="hint">The hollow follows the outside, so the wall is the same everywhere. It stays clear of stones (deeper than their culets and setting feet){plate ? " and of an ear post" : ""}. Below 0.6 mm a casting may not fill.</p>
      </>}
    </Section>
  );
}

export function ShapePanel() {
  const shape = useStore((s) => s.design.shape);
  const kind = useStore((s) => kindOf(s.design));
  const info = KINDS[kind];
  const wide = kind === "bracelet";
  const mutate = useStore((s) => s.mutate);
  const set = <K extends keyof ShapeParams>(k: K, v: ShapeParams[K]) =>
    mutate((d) => {
      d.shape[k] = v;
    }, "shape-" + k);
  const size = describeSize(shape.innerDiameter);
  return (
    <div className="panel">
      {kind === "ring" && <Section title="Start from a design" open={false}>
        <div className="chips">
          {STARTERS.map((st) => (
            <button key={st.id} className="chip" onClick={() => useStore.getState().setDesign({ ...st.make(), shape: { ...st.make().shape, innerDiameter: shape.innerDiameter } })}>
              {st.name}
            </button>
          ))}
        </div>
      </Section>}
      <Section info="shank" title={kind === "ring" ? "Base ring" : "Base shape"}>
        {info.groups.map((g) => (
          <div key={g} className="base-group">
            <div className="mini-label">{g}</div>
            <div className="chips">
              {basesFor(kind).filter((b) => b.group === g).map((b) => (
                <button
                  key={b.id}
                  className={"chip" + (shape.profile === b.id ? " active" : "")}
                  onClick={() =>
                    mutate((d) => {
                      d.shape = { ...baseShape(b.id, kind === "ring" || isPlateKind(kind) ? (b.shape.innerDiameter ?? shape.innerDiameter) : shape.innerDiameter), protectInner: kind === "hoops" ? false : shape.protectInner };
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
      {kind === "ring" && (
        <Section
          info="ring-size"
          title="Ring size"
          right={<span className="pill">US {size.us} · EU {size.eu} · UK {size.uk || "–"}</span>}
        >
          <Slider label="US size" value={+diameterToUs(shape.innerDiameter).toFixed(2)} min={2} max={15} step={0.25} onChange={(v) => set("innerDiameter", +usToDiameter(v).toFixed(2))} />
          <Slider label="Inner diameter" value={shape.innerDiameter} min={13} max={24} step={0.05} unit="mm" onChange={(v) => set("innerDiameter", v)} />
          <button className="btn link" onClick={() => useStore.getState().setUI({ tab: "size" })}>Size chart & how to measure →</button>
        </Section>
      )}
      {kind === "bracelet" && (
        <Section title="Bracelet size" right={<span className="pill">{info.short(shape.innerDiameter)}</span>}>
          <div className="chips">
            {info.sizes.map((o) => (
              <button key={o.value} className={"chip" + (Math.abs(shape.innerDiameter - o.value) < 0.3 ? " active" : "")} onClick={() => set("innerDiameter", o.value)}>
                {o.label.split(" · ")[0]}
              </button>
            ))}
          </div>
          <Slider label="Inside width" value={shape.innerDiameter} min={info.range[0]} max={info.range[1]} step={info.range[2]} unit="mm" onChange={(v) => set("innerDiameter", v)} hint="Across the wide way, inside" />
          <Slider label="Oval" value={shape.oval ?? 1} min={1} max={1.35} step={0.01} onChange={(v) => set("oval", v)} hint="1 = round. Wrists are oval, so most bangles are a little flatter top to bottom." />
          <Slider label="Opening" value={shape.gap ?? 0} min={0} max={50} step={0.5} unit="mm" onChange={(v) => set("gap", v)} hint="0 = a closed bangle. Open it to make a cuff." />
          {(shape.gap ?? 0) > 0 && <Slider label="Opening position" value={shape.gapAt ?? 270} min={0} max={359} step={1} unit="°" onChange={(v) => set("gapAt", v)} hint="270° = underneath, at the inside of the wrist" />}
          <button className="btn link" onClick={() => useStore.getState().setUI({ tab: "size" })}>How to measure your wrist →</button>
        </Section>
      )}
      {kind === "hoops" && (
        <Section info="hoop" title="Hoop size" right={<span className="pill">{info.short(shape.innerDiameter)}</span>}>
          <div className="chips">
            {info.sizes.map((o) => (
              <button key={o.value} className={"chip" + (Math.abs(shape.innerDiameter - o.value) < 0.3 ? " active" : "")} onClick={() => set("innerDiameter", o.value)}>
                {o.value} mm
              </button>
            ))}
          </div>
          <Slider label="Inside diameter" value={shape.innerDiameter} min={info.range[0]} max={info.range[1]} step={info.range[2]} unit="mm" onChange={(v) => set("innerDiameter", v)} />
          <Slider label="Oval" value={shape.oval ?? 1} min={1} max={1.6} step={0.01} onChange={(v) => set("oval", v)} hint="Stretch the hoop into an oval drop" />
          <Slider info="post" label="Ear post" value={shape.post ?? 0.8} min={0.6} max={1.2} step={0.05} unit="mm" onChange={(v) => set("post", v)} hint="Standard ear wire is 0.8 mm (20 gauge)" />
          <Slider label="Opening" value={shape.gap ?? 2.8} min={1} max={8} step={0.1} unit="mm" onChange={(v) => set("gap", v)} hint="Where the post clicks into the hoop" />
          <p className="hint">Hoops are made as a pair: weight and price cover both earrings.</p>
        </Section>
      )}
      {isPlateKind(kind) && <PlateControls />}
      {isPlateKind(kind) && !shape.openwork?.enabled && <HollowControls plate />}
      {!isPlateKind(kind) && <>
      <Section info="shank" title="Band dimensions">
        <Slider label="Width" value={shape.width} min={1} max={wide ? 40 : 16} step={0.05} unit="mm" onChange={(v) => set("width", v)} />
        <Slider label="Thickness" value={shape.thickness} min={0.8} max={wide ? 8 : 6} step={0.05} unit="mm" onChange={(v) => set("thickness", v)} />
        <Slider label="Top width" value={shape.topWidth} min={1} max={wide ? 50 : 22} step={0.05} unit="mm" onChange={(v) => set("topWidth", v)} />
        <Slider label="Top thickness" value={shape.topThickness} min={0.8} max={9} step={0.05} unit="mm" onChange={(v) => set("topThickness", v)} />
        <Slider label="Top concentration" value={shape.topFocus} min={0.5} max={14} step={0.1} onChange={(v) => set("topFocus", v)} hint="How quickly the band grows toward the top" />
      </Section>
      {(kind === "ring" || kind === "bracelet") && !(shape.gap ?? 0) && <SplitControls />}
      {kind !== "hoops" && <HollowControls plate={false} />}
      {kind === "ring" && <Section info="signet" title="Signet face">
        <Slider label="Flat top (shave)" value={shape.flatTop} min={0} max={Math.max(0.1, shape.topThickness - 0.6)} step={0.05} unit="mm" onChange={(v) => set("flatTop", v)} />
        <Slider label="Squareness" value={shape.plateau} min={0} max={1} step={0.01} onChange={(v) => set("plateau", v)} />
      </Section>}
      <Section info="profile" title="Profile (cross-section)">
        <Slider label="Outer dome" value={shape.dome} min={0.08} max={2.5} step={0.01} onChange={(v) => set("dome", v)} hint="Low = flat top, 1 = round, 2 = knife edge" />
        <Slider info="comfort-fit" label="Inner comfort" value={shape.innerComfort} min={0.05} max={1.2} step={0.01} onChange={(v) => set("innerComfort", v)} />
        <Slider label="Edge roundness" value={shape.edge} min={0.08} max={2} step={0.01} onChange={(v) => set("edge", v)} />
        <Slider label="Concave" value={shape.concave} min={0} max={1} step={0.01} onChange={(v) => set("concave", v)} />
        <Toggle info="comfort-fit" label={kind === "hoops" ? "Filters keep inside smooth" : "Filters keep inside smooth (comfort fit)"} value={shape.protectInner} onChange={(v) => set("protectInner", v)} />
      </Section>
      {kind !== "hoops" && <OpenworkSection plate={false} />}
      </>}
    </div>
  );
}

const OUTLINES: [Outline, string][] = [
  ["circle", "Circle"], ["oval", "Oval"], ["heart", "Heart"], ["drop", "Drop"], ["cushion", "Cushion"],
  ["hexagon", "Hexagon"], ["shield", "Shield"], ["star", "Star"], ["flower", "Flower"], ["bar", "Bar"],
];

function PlateControls() {
  const shape = useStore((s) => s.design.shape);
  const kind = useStore((s) => kindOf(s.design));
  const mutate = useStore((s) => s.mutate);
  const info = KINDS[kind];
  const pl = plateOf(shape);
  const setP = <K extends keyof PlateParams>(k: K, v: PlateParams[K]) =>
    mutate((d) => {
      d.shape.plate = { ...plateOf(d.shape), [k]: v };
    }, "plate-" + k);
  /** Change the height and keep the proportions. */
  const setHeight = (h: number) =>
    mutate((d) => {
      const p = plateOf(d.shape);
      const k = h / d.shape.innerDiameter;
      d.shape.plate = { ...p, width: +(p.width * k).toFixed(2) };
      d.shape.innerDiameter = h;
    }, "shape-innerDiameter");
  const fittings: [Fitting, string, string][] = kind === "pendant"
    ? [["loop", "Jump ring", "A round ring on top for the chain"], ["bail", "Bail", "A wide loop the chain slides through"], ["none", "None", "No fitting: glue-on, charm or to solder yourself"]]
    : [["post", "Stud post", "A straight post behind, for a butterfly back"], ["hook", "Ear hook", "A French hook on top: the shape hangs below the ear"], ["none", "None", "No fitting"]];
  const problem = fittingProblem(shape);
  const wireLabel = pl.fitting === "post" ? "Post" : pl.fitting === "hook" ? "Hook wire" : "Wire";
  return (
    <>
      <Section title="Size" right={<span className="pill">{shape.innerDiameter.toFixed(1)} × {pl.width.toFixed(1)} mm</span>}>
        <div className="chips">
          {info.sizes.map((o) => (
            <button key={o.value} className={"chip" + (Math.abs(shape.innerDiameter - o.value) < 0.3 ? " active" : "")} onClick={() => setHeight(o.value)}>
              {o.value} mm
            </button>
          ))}
        </div>
        <Slider label="Height" value={shape.innerDiameter} min={info.range[0]} max={info.range[1]} step={info.range[2]} unit="mm" onChange={setHeight} hint="Top to bottom, without the fitting" />
        <Slider label="Width" value={pl.width} min={2} max={Math.max(60, info.range[1] * 1.6)} step={0.1} unit="mm" onChange={(v) => setP("width", v)} />
      </Section>
      <Section title="Outline">
        <div className="chips">
          {OUTLINES.map(([id, name]) => (
            <button key={id} className={"chip" + (pl.outline === id ? " active" : "")} onClick={() => setP("outline", id)}>{name}</button>
          ))}
        </div>
      </Section>
      <Section info="plate" title="Body">
        <Slider label="Thickness" value={pl.thickness} min={0.6} max={4} step={0.05} unit="mm" onChange={(v) => setP("thickness", v)} hint="At the edge" />
        <Slider label="Front dome" value={pl.dome} min={0} max={4} step={0.05} unit="mm" onChange={(v) => setP("dome", v)} hint="0 = flat face; more = a puffy, pebble-like front" />
        <Slider label="Back dome" value={pl.backDome} min={0} max={3} step={0.05} unit="mm" onChange={(v) => setP("backDome", v)} hint="0 = flat back, the easiest to wear and to cast" />
        <Slider label="Edge roundness" value={pl.edge} min={0.1} max={1} step={0.01} onChange={(v) => setP("edge", v)} />
        <Toggle label="Filters keep the back smooth" value={shape.protectInner} onChange={(v) => mutate((d) => { d.shape.protectInner = v; }, "shape-protectInner")} />
      </Section>
      <Section info="fitting" title="Fitting">
        <div className="chips">
          {fittings.map(([id, name, hint]) => (
            <button key={id} title={hint} className={"chip" + (pl.fitting === id ? " active" : "")} onClick={() => setP("fitting", id)}>{name}</button>
          ))}
        </div>
        <p className="hint">{fittings.find((f) => f[0] === pl.fitting)?.[2]}</p>
        {pl.fitting !== "none" && <Slider label={wireLabel} value={pl.wire} min={0.6} max={2.5} step={0.05} unit="mm" onChange={(v) => setP("wire", v)} hint={pl.fitting === "post" || pl.fitting === "hook" ? "Standard ear wire is 0.8 mm (20 gauge)" : undefined} />}
        {(pl.fitting === "loop" || pl.fitting === "bail") && <Slider info="jump-ring" label="Loop size" value={pl.loopSize} min={2} max={10} step={0.1} unit="mm" onChange={(v) => setP("loopSize", v)} hint="Inside; make it wider than your chain's clasp" />}
        {pl.fitting !== "none" && <>
          <Slider label={pl.fitting === "post" ? "Post left / right" : "Move sideways"} value={pl.fitX ?? 0} min={-pl.width / 2} max={pl.width / 2} step={0.05} unit="mm" onChange={(v) => setP("fitX", v)} />
          <Slider label={pl.fitting === "post" ? "Post up / down" : "Move up / down"} value={pl.fitY ?? 0} min={pl.fitting === "post" ? -shape.innerDiameter / 2 : -shape.innerDiameter / 2} max={pl.fitting === "post" ? shape.innerDiameter / 2 : 3} step={0.05} unit="mm" onChange={(v) => setP("fitY", v)} hint={pl.fitting === "post" ? "From the centre of the back" : "From the top of the outline"} />
        </>}
        {problem && <p className="warn">{problem}</p>}
        {info.pair && <p className="hint">Earrings are made as a pair: weight and price cover both.</p>}
      </Section>
      <OpenworkSection plate />
    </>
  );
}

const FRAMES: [OpenFrame, string][] = [
  ["ogee", "Talavera"], ["quatrefoil", "Quatrefoil"], ["circle", "Circle"], ["diamond", "Diamond"],
  ["hexagon", "Hexagon"], ["heart", "Heart"], ["none", "No frame"],
];
const MOTIFS: [OpenMotif, string][] = [
  ["fleur", "Fleur"], ["flower", "Flower"], ["star", "Star"], ["cross", "Cross"], ["petals", "Petals"], ["custom", "Your design"], ["none", "None"],
];

/** A pierced frame and motif: on top of a ring or bracelet, or as the whole body of a pendant or earring. */
function OpenworkSection({ plate }: { plate: boolean }) {
  const shape = useStore((s) => s.design.shape);
  const mutate = useStore((s) => s.mutate);
  const o = openworkOf(shape);
  const pieces = openworkPiecesOf(shape, plate);
  const setO = <K extends keyof OpenworkParams>(k: K, v: OpenworkParams[K]) =>
    mutate((d) => {
      d.shape.openwork = { ...openworkOf(d.shape), [k]: v };
    }, "openwork-" + k);
  return (
    <Section info="openwork" title={plate ? "Openwork" : "Openwork centrepiece"} open={o.enabled}>
      <Toggle label={plate ? "Pierced openwork body" : "Openwork on top"} value={o.enabled} onChange={(v) => setO("enabled", v)} />
      <p className="hint">
        {plate
          ? "The solid body becomes a pierced frame with a motif inside, the size of the piece."
          : "A pierced frame with a motif inside, set on top of a thin band (Talavera style)."}
      </p>
      {o.enabled && <>
        <div className="sublabel">Frame</div>
        <div className="chips">
          {FRAMES.map(([id, name]) => (
            <button key={id} className={"chip" + (o.frame === id ? " active" : "")} onClick={() => setO("frame", id)}>{name}</button>
          ))}
        </div>
        <div className="sublabel">Motif</div>
        <div className="chips">
          {MOTIFS.map(([id, name]) => (
            <button key={id} className={"chip" + (o.motif === id ? " active" : "")} onClick={() => setO("motif", id)}>{name}</button>
          ))}
        </div>
        {pieces === 0 && <p className="warn">Nothing to make: the shape is too small or too thin at this size. Make it bigger or the wire wider.</p>}
        {pieces > 1 && <p className="warn">It falls into {pieces} separate pieces that wouldn't hold together. Make the element bigger, move it to touch the frame, or widen the wire{plate ? "" : ". Or turn off \"Open the band under it\" so they rest on the band"}.</p>}
        {o.motif === "custom" && <>
          <StampSourceControl
            label="Element"
            value={o.glyph ?? "❀"}
            mask={o.mask ?? ""}
            onChange={(patch) => mutate((d) => { d.shape.openwork = { ...openworkOf(d.shape), ...(patch as Partial<OpenworkParams>) }; }, "openwork-glyph")}
          />
          {(o.glyph ?? "") === "text" && <TextInput label="Text" value={o.text ?? ""} onChange={(v) => setO("text", v)} />}
          <p className="hint">Upload an SVG or a black-on-white image (black becomes metal), draw one, or pick a symbol. Repeat it round the middle to make a fleur or a mandala.</p>
          <Slider label="Copies around the middle" value={o.symmetry ?? 1} min={1} max={16} step={1} onChange={(v) => setO("symmetry", v)} />
          <Toggle label="Mirror each copy (kaleidoscope)" value={!!o.kaleido} onChange={(v) => setO("kaleido", v)} />
          <Slider label="Element size" value={o.elemSize ?? 0.6} min={0.1} max={2} step={0.01} onChange={(v) => setO("elemSize", v)} hint="Relative to the frame" />
          <Slider label="Distance from the middle" value={o.elemOffset ?? 0} min={0} max={1} step={0.01} onChange={(v) => setO("elemOffset", v)} />
          <Slider label="Turn" value={o.elemTurn ?? 0} min={-180} max={180} step={1} unit="°" onChange={(v) => setO("elemTurn", v)} />
        </>}
        {!plate && <>
          <Slider label="Length" value={o.size} min={4} max={30} step={0.1} unit="mm" onChange={(v) => setO("size", v)} hint="Along the band" />
          <Slider label="Height" value={o.across} min={3} max={30} step={0.1} unit="mm" onChange={(v) => setO("across", v)} hint="Across the band" />
        </>}
        <Slider info="openwork" label="Wire" value={o.wire} min={0.4} max={2} step={0.05} unit="mm" onChange={(v) => setO("wire", v)} hint="Width of the frame and motif lines; 0.6 mm or more casts well" />
        <Slider label="Thickness" value={o.thickness} min={0.5} max={3} step={0.05} unit="mm" onChange={(v) => setO("thickness", v)} />
        {!plate && <>
          <Slider label="Lift" value={o.lift} min={-1} max={3} step={0.05} unit="mm" onChange={(v) => setO("lift", v)} hint="Raise it off the band, or sink it in" />
          <Toggle label="Open the band under it" value={o.cutBand} onChange={(v) => setO("cutBand", v)} />
        </>}
        {plate && o.frame === "none" && <p className="hint">Without a frame the motif alone is the piece.</p>}
        {plate && o.motif === "none" && <p className="hint">With no motif nothing joins the centre: a stud post needs one.</p>}
      </>}
    </Section>
  );
}
