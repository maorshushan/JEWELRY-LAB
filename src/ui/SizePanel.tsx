import { useEffect, useState } from "react";
import { useStore } from "../store";
import { SIZE_TABLE, describeSize } from "../data/sizes";
import { Section, Slider } from "./controls";

export function SizePanel() {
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
