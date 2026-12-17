import { useStore } from "../store";
import { ENVS, moveCamera, useRuntime } from "../runtime";
import { Slider, Toggle } from "./controls";
import { UI } from "./icons";

/** Preset points of view: azimuth and elevation in degrees (0° = in front of the piece). */
const VIEWS: { id: string; label: string; az: number; el: number }[] = [
  { id: "front", label: "Front", az: 0, el: 4 },
  { id: "three", label: "¾", az: 34, el: 15 },
  { id: "side", label: "Side", az: 90, el: 4 },
  { id: "top", label: "Top", az: 0, el: 86 },
  { id: "back", label: "Back", az: 180, el: 10 },
  { id: "below", label: "Below", az: 30, el: -55 },
];

const LENSES: { mm: number; label: string }[] = [
  { mm: 28, label: "Wide" },
  { mm: 45, label: "Normal" },
  { mm: 85, label: "Portrait" },
  { mm: 135, label: "Macro" },
];

function LightTab() {
  const ui = useStore((s) => s.ui);
  const setUI = useStore((s) => s.setUI);
  return (
    <>
      <div className="mini-label">Setup</div>
      <div className="chips">
        {ENVS.map((e) => (
          <button key={e.id} className={"chip" + (ui.envId === e.id ? " active" : "")} onClick={() => setUI({ envId: e.id })}>
            <span className="dot" style={{ background: e.background }} /> {e.name}
          </button>
        ))}
      </div>
      <Slider view label="Light angle" value={ui.lightTurn} min={-180} max={180} step={1} unit="°" onChange={(v) => setUI({ lightTurn: v })} hint="Turn the lights around the piece to move the reflections" />
      <Slider view label="Brightness" value={ui.brightness} min={0.4} max={2} step={0.01} unit="×" onChange={(v) => setUI({ brightness: v })} />
      <Slider view label="Sparkle glow" value={ui.sparkle} min={0} max={2.5} step={0.05} onChange={(v) => setUI({ sparkle: v })} />
      <button className="btn link" onClick={() => setUI({ lightTurn: 0, brightness: 1, sparkle: 1 })}>Reset lighting</button>
      <p className="hint">Renders and photos use the same lighting.</p>
    </>
  );
}

function CameraTab() {
  const cam = useRuntime((s) => s.camState);
  const lens = useStore((s) => s.ui.lens);
  const autoRotate = useStore((s) => s.ui.autoRotate);
  const setUI = useStore((s) => s.setUI);
  const az = cam ? Math.round(((cam.az % 360) + 540) % 360 - 180) : 0;
  const el = cam ? Math.round(cam.el) : 15;
  const zoom = cam ? cam.fit / cam.dist : 1;
  return (
    <>
      <div className="mini-label">View</div>
      <div className="chips">
        {VIEWS.map((v) => (
          <button key={v.id} className="chip" onClick={() => moveCamera({ az: v.az, el: v.el, fit: true })}>{v.label}</button>
        ))}
        <button className="chip" onClick={() => moveCamera({ fit: true })} title="Bring the whole piece into view">Fit</button>
      </div>
      <Slider view label="Orbit" value={az} min={-180} max={180} step={1} unit="°" onChange={(v) => moveCamera({ az: v, instant: true })} hint="Around the piece. 0° = in front" />
      <Slider view label="Height" value={el} min={-85} max={89} step={1} unit="°" onChange={(v) => moveCamera({ el: v, instant: true })} hint="Below 0° looks up from under the floor" />
      <Slider view label="Zoom" value={+zoom.toFixed(2)} min={0.3} max={5} step={0.01} unit="×" onChange={(v) => cam && moveCamera({ dist: cam.fit / Math.max(0.05, v), instant: true })} />
      <div className="mini-label">Lens</div>
      <div className="chips">
        {LENSES.map((l) => (
          <button key={l.mm} className={"chip" + (lens === l.mm ? " active" : "")} onClick={() => setUI({ lens: l.mm })}>
            {l.label} <span className="muted">{l.mm} mm</span>
          </button>
        ))}
      </div>
      <Slider view label="Focal length" value={lens} min={18} max={200} step={1} unit="mm" onChange={(v) => setUI({ lens: v })} hint="Longer lenses flatten the perspective, like a jewelry photographer's macro lens" />
      <Toggle label="Turntable (auto-rotate)" value={autoRotate} onChange={(v) => setUI({ autoRotate: v })} />
    </>
  );
}

/** Floating Studio panel over the view: lighting and camera, outside the design tabs. */
export function StudioPanel() {
  const tab = useStore((s) => s.ui.studio);
  const setUI = useStore((s) => s.setUI);
  if (!tab) return null;
  return (
    <div className="studio-panel" role="dialog" aria-label="Studio: lighting and camera">
      <div className="studio-head">
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === "light"} className={tab === "light" ? "active" : ""} onClick={() => setUI({ studio: "light" })}>{UI.light()} Light</button>
          <button role="tab" aria-selected={tab === "camera"} className={tab === "camera" ? "active" : ""} onClick={() => setUI({ studio: "camera" })}>{UI.camera()} Camera</button>
        </div>
        <button className="icon-btn" aria-label="Close" onClick={() => setUI({ studio: false })}>{UI.close()}</button>
      </div>
      <div className="studio-body">{tab === "light" ? <LightTab /> : <CameraTab />}</div>
    </div>
  );
}
