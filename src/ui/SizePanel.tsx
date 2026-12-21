import { useEffect, useState } from "react";
import { useStore } from "../store";
import { SIZE_TABLE, describeSize } from "../data/sizes";
import { Section, Slider } from "./controls";
import { KINDS, kindOf } from "../data/kinds";

export function SizePanel() {
  const kind = useStore((s) => kindOf(s.design));
  if (kind === "bracelet") return <BraceletSize />;
  if (kind === "hoops") return <HoopSize />;
  if (kind === "pendant" || kind === "earrings") return <PlateSize kind={kind} />;
  return <RingSize />;
}

// Hand circumference (around the knuckles, thumb tucked in) a closed bangle has to slip over,
// and wrist circumference for cuffs. Inside widths are for a slightly oval bangle.
const BANGLE_TABLE = [
  { size: "XS", d: 54, hand: "170–180", wrist: "13–14" },
  { size: "S", d: 58, hand: "180–195", wrist: "14–15.5" },
  { size: "M", d: 62, hand: "195–205", wrist: "15.5–17" },
  { size: "L", d: 66, hand: "205–215", wrist: "17–18.5" },
  { size: "XL", d: 70, hand: "215–225", wrist: "18.5–20" },
];

function BraceletSize() {
  const shape = useStore((s) => s.design.shape);
  const mutate = useStore((s) => s.mutate);
  const info = KINDS.bracelet;
  const d = shape.innerDiameter;
  const cuff = (shape.gap ?? 0) > 0;
  const setD = (v: number) => mutate((x) => void (x.shape.innerDiameter = v), "size");
  const oval = shape.oval ?? 1;
  // perimeter of the inside ellipse (Ramanujan)
  const a = d / 2, b = d / 2 / oval;
  const h = ((a - b) / (a + b)) ** 2;
  const around = Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  return (
    <div className="panel">
      <Section info="ring-size" title="Your size">
        <div className="size-hero">
          <div><b>{info.short(d).split(" · ")[0]}</b><span>Size</span></div>
          <div><b>{d.toFixed(1)}</b><span>Inside width, mm</span></div>
          <div><b>{(around / 10).toFixed(1)}</b><span>Inside around, cm</span></div>
        </div>
        <Slider label="Inside width" value={d} min={info.range[0]} max={info.range[1]} step={info.range[2]} unit="mm" onChange={setD} />
        <p className="hint">{cuff
          ? "This is a cuff: it goes on sideways over the narrow part of the wrist, so size it to the wrist and leave about 2.5 cm for the opening."
          : "This is a closed bangle: it has to slip over your hand, so size it to your hand, not your wrist."}</p>
      </Section>
      <Section title="Size chart">
        <div className="table-wrap">
          <table className="size-table">
            <thead>
              <tr><th>Size</th><th>Inside mm</th><th>Hand cm</th><th>Wrist cm</th></tr>
            </thead>
            <tbody>
              {BANGLE_TABLE.map((r) => (
                <tr key={r.size} className={Math.abs(r.d - d) < 2 ? "active" : ""} onClick={() => setD(r.d)}>
                  <td>{r.size}</td><td>{r.d}</td><td>{(+r.hand.split("–")[0] / 10).toFixed(1)}–{(+r.hand.split("–")[1] / 10).toFixed(1)}</td><td>{r.wrist}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Tap a row to use that size. Bangle sizes vary between makers; these are typical values.</p>
      </Section>
      <Section title="How to measure">
        <ol className="guide">
          <li><b>Bangle (closed).</b> Tuck your thumb into your palm as if putting a bangle on, and wrap a tape or string around the widest part of your hand, over the knuckles. Find that number in the "Hand cm" column.</li>
          <li><b>Cuff (open).</b> Wrap a tape around your wrist just below the wrist bone. Find it in the "Wrist cm" column. The opening sits on the inside of the wrist.</li>
          <li><b>Measure a bangle that fits.</b> Measure the inside width of one you already wear, the wide way, edge to edge.</li>
        </ol>
        <div className="tips">
          <b>Tips for a good fit</b>
          <ul>
            <li>Between sizes, a bangle should go up a size (it must pass the hand); a cuff can go down, since it bends a little.</li>
            <li>Wide or heavy bangles feel tighter: add 1–2 mm inside.</li>
            <li>A slightly oval bangle (Oval 1.1–1.15 in the Shape tab) sits closer on the wrist than a round one.</li>
          </ul>
        </div>
      </Section>
    </div>
  );
}

function HoopSize() {
  const d = useStore((s) => s.design.shape.innerDiameter);
  const mutate = useStore((s) => s.mutate);
  const info = KINDS.hoops;
  const setD = (v: number) => mutate((x) => void (x.shape.innerDiameter = v), "size");
  const rows = [
    { d: 8, look: "Huggie: hugs the lobe, for a second or third piercing" },
    { d: 12, look: "Small huggie: snug on the lobe" },
    { d: 15, look: "Small hoop: everyday, sits just below the lobe" },
    { d: 20, look: "Classic: the most worn size" },
    { d: 30, look: "Medium: noticeable, still light" },
    { d: 40, look: "Large: reaches toward the jaw" },
    { d: 60, look: "Statement: keep the wire thin to save weight" },
  ];
  return (
    <div className="panel">
      <Section info="hoop" title="Hoop size">
        <div className="size-hero">
          <div><b>{d.toFixed(0)}</b><span>Inside, mm</span></div>
          <div><b>×2</b><span>A pair</span></div>
        </div>
        <Slider label="Inside diameter" value={d} min={info.range[0]} max={info.range[1]} step={info.range[2]} unit="mm" onChange={setD} />
      </Section>
      <Section title="Size guide">
        <div className="table-wrap">
          <table className="size-table">
            <thead><tr><th>Inside mm</th><th>How it looks</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.d} className={Math.abs(r.d - d) < 1 ? "active" : ""} onClick={() => setD(r.d)}>
                  <td>{r.d}</td><td style={{ textAlign: "left" }}>{r.look}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="tips">
          <b>Tips</b>
          <ul>
            <li>Hold a coin or ruler against your lobe in a mirror to see how a size will hang.</li>
            <li>Big hoops get heavy fast: above 40 mm, keep the tube under 2.5 mm or make it hollow when casting.</li>
            <li>The ear post is 0.8 mm by default, the standard 20 gauge.</li>
          </ul>
        </div>
      </Section>
    </div>
  );
}

const PENDANT_ROWS = [
  { d: 10, look: "Charm: for a bracelet or layered with other pendants" },
  { d: 15, look: "Dainty: an everyday initial or symbol" },
  { d: 20, look: "Classic: the most worn size" },
  { d: 25, look: "Medium: easy to see across a table" },
  { d: 35, look: "Statement: wear it on its own, on a heavier chain" },
];
const EARRING_ROWS = [
  { d: 4, look: "Tiny stud: a second or third piercing" },
  { d: 6, look: "Small stud: the everyday size" },
  { d: 8, look: "Stud: easy to see, still sits on the lobe" },
  { d: 12, look: "Small drop: hangs just below the lobe" },
  { d: 20, look: "Drop: moves when you move" },
  { d: 30, look: "Long drop: reaches toward the jaw" },
];
const CHAINS = [
  { cm: 40, where: "Choker: sits at the base of the neck" },
  { cm: 45, where: "Princess: just below the collarbone, the most common length" },
  { cm: 50, where: "Matinee: a little lower, good for larger pendants" },
  { cm: 60, where: "Long: mid-chest, over clothes" },
];

function PlateSize({ kind }: { kind: "pendant" | "earrings" }) {
  const shape = useStore((s) => s.design.shape);
  const mutate = useStore((s) => s.mutate);
  const info = KINDS[kind];
  const d = shape.innerDiameter;
  const width = shape.plate?.width ?? d;
  const setD = (v: number) =>
    mutate((x) => {
      if (x.shape.plate) x.shape.plate = { ...x.shape.plate, width: +((x.shape.plate.width * v) / x.shape.innerDiameter).toFixed(2) };
      x.shape.innerDiameter = v;
    }, "size");
  const rows = kind === "pendant" ? PENDANT_ROWS : EARRING_ROWS;
  const near = rows.reduce((a, b) => (Math.abs(b.d - d) < Math.abs(a.d - d) ? b : a));
  return (
    <div className="panel">
      <Section title={kind === "pendant" ? "Pendant size" : "Earring size"}>
        <div className="size-hero">
          <div><b>{d.toFixed(1)}</b><span>Tall, mm</span></div>
          <div><b>{width.toFixed(1)}</b><span>Wide, mm</span></div>
          {info.pair && <div><b>×2</b><span>A pair</span></div>}
        </div>
        <Slider label="Height" value={d} min={info.range[0]} max={info.range[1]} step={info.range[2]} unit="mm" onChange={setD} hint="Width follows; change it on its own in the Shape tab" />
      </Section>
      <Section title="Size guide">
        <div className="table-wrap">
          <table className="size-table">
            <thead><tr><th>Tall mm</th><th>How it looks</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.d} className={r === near ? "active" : ""} onClick={() => setD(r.d)}>
                  <td>{r.d}</td><td style={{ textAlign: "left" }}>{r.look}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Tap a row to use that size. Heights leave out the loop, bail, post or hook.</p>
      </Section>
      {kind === "pendant" ? (
        <Section info="chain-length" title="Chain length">
          <div className="table-wrap">
            <table className="size-table">
              <thead><tr><th>Chain cm</th><th>Where it sits</th></tr></thead>
              <tbody>
                {CHAINS.map((c) => <tr key={c.cm}><td>{c.cm}</td><td style={{ textAlign: "left" }}>{c.where}</td></tr>)}
              </tbody>
            </table>
          </div>
          <div className="tips">
            <b>Tips</b>
            <ul>
              <li>The loop's inside has to fit over the chain's clasp, or be threaded on before the clasp is fitted. 4 mm suits most fine chains.</li>
              <li>A pendant that is heavier than about 6 g pulls a fine chain flat: pick a thicker chain or a lighter design.</li>
            </ul>
          </div>
        </Section>
      ) : (
        <Section title="Tips">
          <div className="tips">
            <ul>
              <li>Hold a coin or a ruler against your lobe in a mirror to see how a size will sit.</li>
              <li>The post and hook are 0.8 mm by default, the standard 20 gauge. Studs need a butterfly back.</li>
              <li>Keep each drop under about 4 g so it hangs straight and doesn't stretch the piercing.</li>
            </ul>
          </div>
        </Section>
      )}
    </div>
  );
}

function RingSize() {
  const d = useStore((s) => s.design.shape.innerDiameter);
  const mutate = useStore((s) => s.mutate);
  const size = describeSize(d);
  const setD = (v: number) => mutate((x) => void (x.shape.innerDiameter = v), "size");
  return (
    <div className="panel">
      <Section title="Your size">
        <div className="size-hero">
          <div><b>{size.us}</b><span>US / CA</span></div>
          <div><b>{size.eu}</b><span>EU / IL / ISO</span></div>
          <div><b>{size.uk || "–"}</b><span>UK / AU</span></div>
          <div><b>{size.jp || "–"}</b><span>Japan</span></div>
        </div>
        <Slider label="Inner diameter" value={d} min={13} max={24} step={0.05} unit="mm" onChange={setD} />
        <p className="hint">Inner circumference: {size.circumference.toFixed(1)} mm</p>
        <button className="btn primary" onClick={() => useStore.getState().setUI({ showMeasure: true })}>Measure a ring on this screen</button>
      </Section>
      <Section title="Size chart">
        <div className="table-wrap">
          <table className="size-table">
            <thead>
              <tr><th>US</th><th>EU / IL</th><th>UK</th><th>JP</th><th>Ø mm</th><th>Circ. mm</th></tr>
            </thead>
            <tbody>
              {SIZE_TABLE.map((r) => (
                <tr key={r.us} className={Math.abs(r.diameter - d) < 0.21 ? "active" : ""} onClick={() => setD(r.diameter)}>
                  <td>{r.us}</td><td>{r.eu}</td><td>{r.uk}</td><td>{r.jp}</td><td>{r.diameter}</td><td>{r.circumference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint">Tap a row to use that size. Conversions are standard approximations, so confirm with your jeweler before casting.</p>
      </Section>
      <Section title="How to measure your finger">
        <ol className="guide">
          <li><b>String or paper method.</b> Wrap a thin strip of paper or non-stretchy string around the base of your finger. Mark where it overlaps, lay it flat and measure the length in mm. That is your <i>inner circumference</i>, which is also your EU/Israeli size. Find it in the "Circ. mm" column.</li>
          <li><b>Measure a ring that fits.</b> Measure the inside diameter of a ring you already wear, edge to edge in mm, or use the on-screen tool above. Use the "Ø mm" column.</li>
          <li><b>Ring sizer.</b> A plastic ring-sizer belt or a jeweler's set of sizing rings is the most accurate option.</li>
        </ol>
        <div className="tips">
          <b>Tips for a good fit</b>
          <ul>
            <li>Measure at the end of the day when your fingers are warm. Fingers are smaller in the morning and in the cold.</li>
            <li>Measure 3–4 times. If you are between sizes, choose the larger one.</li>
            <li>For bands wider than 6 mm, go up ¼ to ½ size, because wide bands feel tighter.</li>
            <li>If your knuckle is large, measure both the knuckle and the base and pick a size in between, so the ring slides over the knuckle.</li>
            <li>Your dominant hand is usually about ½ size larger.</li>
          </ul>
        </div>
      </Section>
    </div>
  );
}

const CARD_W = 85.6, CARD_H = 53.98; // ISO/IEC 7810 ID-1 (bank cards, ID cards)

/** A first guess at CSS pixels per millimetre: phones are about 6, desktop monitors about 3.8. */
function guessPxPerMm() {
  const saved = Number(localStorage.getItem("rs.pxPerMm"));
  if (saved) return saved;
  const phone = Math.min(window.innerWidth, window.innerHeight) < 600 && matchMedia("(pointer: coarse)").matches;
  return phone ? 6.1 : 96 / 25.4;
}

export function MeasureModal() {
  const show = useStore((s) => s.ui.showMeasure);
  const [pxPerMm, setPx] = useState(guessPxPerMm);
  const [step, setStep] = useState<"card" | "ring">(() => (localStorage.getItem("rs.pxPerMm") ? "ring" : "card"));
  const [dia, setDia] = useState(useStore.getState().design.shape.innerDiameter);
  const [vw, setVw] = useState(() => window.innerWidth);
  const [rotated, setRotated] = useState<boolean | null>(null); // null = automatic
  useEffect(() => {
    const on = () => setVw(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  if (!show) return null;
  const close = () => useStore.getState().setUI({ showMeasure: false });
  // the stage is the modal width (max 620) minus margins; stand the card up when it doesn't fit lying down
  const stageW = Math.min(620, vw) - 36 - 16;
  const portrait = rotated ?? CARD_W * pxPerMm > stageW;
  const cardW = (portrait ? CARD_H : CARD_W) * pxPerMm, cardH = (portrait ? CARD_W : CARD_H) * pxPerMm;
  const nudge = (k: number) => setPx((v) => Math.min(12, Math.max(2, +(v * k).toFixed(3))));
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal measure" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{step === "card" ? "1 · Calibrate your screen" : "2 · Measure your ring"}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close">✕</button>
        </header>
        <div className="measure-body">
          {step === "card" ? (
            <>
              <p>{portrait
                ? "Hold a bank card or ID card upright against the screen, its top edge on the outline's top edge. Adjust until the outline is exactly as wide as the card."
                : "Hold a bank card or ID card flat against the screen, over the outline. Adjust until the outline matches the card's edges exactly."}</p>
              <Slider label="Size" value={pxPerMm} min={2} max={12} step={0.01} onChange={setPx} />
              <div className="measure-controls">
                <button className="btn" onClick={() => nudge(1 / 1.003)} aria-label="A little smaller">−</button>
                <button className="btn" onClick={() => nudge(1.003)} aria-label="A little larger">+</button>
                <button className="btn ghost" onClick={() => setRotated(!portrait)}>Rotate card</button>
              </div>
              <div className={"measure-stage measure-stage--card" + (portrait ? " measure-stage--portrait" : "")} style={portrait ? undefined : { height: cardH + 24 }}>
                <div className={"card-shape" + (portrait ? " card-shape--portrait" : "")} style={{ width: cardW, height: cardH }}>
                  <span>{portrait ? "54 mm wide" : "85.6 × 54 mm"}</span>
                </div>
              </div>
              <button className="btn primary" onClick={() => { localStorage.setItem("rs.pxPerMm", String(pxPerMm)); setStep("ring"); }}>The card matches · next</button>
            </>
          ) : (
            <>
              <p>Lay a ring that fits you on the screen. Adjust until the circle's <b>outer edge</b> touches the <b>inside</b> of the ring.</p>
              <div className="measure-stage">
                <div className="ring-circle" style={{ width: dia * pxPerMm, height: dia * pxPerMm }}>
                  <span>{dia.toFixed(1)} mm<br />US {describeSize(dia).us} · EU {describeSize(dia).eu}</span>
                </div>
              </div>
              <Slider label="Inner diameter" value={dia} min={12} max={25} step={0.05} unit="mm" onChange={setDia} />
              <div className="row">
                <button className="btn ghost" onClick={() => setStep("card")}>Re-calibrate</button>
                <button className="btn primary" onClick={() => { useStore.getState().mutate((d) => void (d.shape.innerDiameter = +dia.toFixed(2))); close(); }}>Use this size</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
