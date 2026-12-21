import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStore } from "../store";
import { Info } from "./Info";

function endInteraction() {
  if (useStore.getState().ui.interacting) useStore.getState().setUI({ interacting: false });
}

export function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
  hint?: string;
  /** the slider doesn't change the piece (camera, lights): keep full-quality geometry while dragging */
  view?: boolean;
  /** a guide entry explained by an (i) next to the label */
  info?: string;
}) {
  const { label, value, min, max, step, unit, onChange, hint, view, info } = props;
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    window.addEventListener("pointerup", endInteraction);
    return () => window.removeEventListener("pointerup", endInteraction);
  }, []);
  const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="ctl slider" title={hint}>
      <span className="ctl-label">{label}{info && <Info id={info} />}</span>
      <span className="slider-row">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          style={{ "--pct": `${pct}%` } as React.CSSProperties}
          onPointerDown={() => !view && useStore.getState().setUI({ interacting: true })}
          onKeyUp={endInteraction}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <input
          className="num"
          inputMode="decimal"
          value={text ?? value.toFixed(decimals)}
          onFocus={(e) => {
            setText(value.toFixed(decimals));
            e.target.select();
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const v = Number(text);
            if (text !== null && isFinite(v)) onChange(Math.min(max * 4, Math.max(min - Math.abs(min) * 4, v)));
            setText(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        {unit && <span className="unit">{unit}</span>}
      </span>
    </label>
  );
}

export function Toggle({ label, value, onChange, info }: { label: string; value: boolean; onChange: (v: boolean) => void; info?: string }) {
  return (
    <label className="ctl toggle">
      <span className="ctl-label">{label}{info && <Info id={info} />}</span>
      <button type="button" role="switch" aria-checked={value} className={"switch" + (value ? " on" : "")} onClick={() => onChange(!value)}>
        <span />
      </button>
    </label>
  );
}

export function Select({ label, value, options, onChange, info }: {
  info?: string;
  label: string;
  value: string;
  options: { value: string; label: string; group?: string }[];
  onChange: (v: string) => void;
}) {
  const groups = [...new Set(options.map((o) => o.group ?? ""))];
  return (
    <label className="ctl select">
      <span className="ctl-label">{label}{info && <Info id={info} />}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {groups.map((g) =>
          g ? (
            <optgroup key={g} label={g}>
              {options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </optgroup>
          ) : (
            options.filter((o) => !o.group).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
          ),
        )}
      </select>
    </label>
  );
}

export function Seed({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="ctl seed">
      <span className="ctl-label">{label}</span>
      <span className="seed-row">
        <button type="button" className="btn ghost" onClick={() => onChange(Math.max(0, value - 1))}>−</button>
        <span className="seed-val">#{value}</span>
        <button type="button" className="btn ghost" onClick={() => onChange(value + 1)}>+</button>
        <button type="button" className="btn" onClick={() => onChange(Math.floor(Math.random() * 9999))}>Shuffle</button>
      </span>
    </label>
  );
}

export function TextInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="ctl text">
      <span className="ctl-label">{label}</span>
      <input type="text" value={value} maxLength={12} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

export function Section({ title, children, right, open: initial = true, info }: { title: string; children: ReactNode; right?: ReactNode; open?: boolean; info?: string }) {
  const [open, setOpen] = useState(initial);
  return (
    <section className={"section" + (open ? " open" : "")}>
      <header onClick={() => setOpen(!open)}>
        <h3>{title}{info && <Info id={info} />}</h3>
        <span className="section-right" onClick={(e) => e.stopPropagation()}>{right}</span>
        <span className="chev">{open ? "▾" : "▸"}</span>
      </header>
      {open && <div className="section-body">{children}</div>}
    </section>
  );
}

export function Swatches<T extends string>({ items, value, onChange }: {
  items: { id: T; name: string; color: string; sub?: string }[];
  value: string;
  onChange: (id: T) => void;
}) {
  return (
    <div className="swatches">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={"swatch" + (it.id === value ? " active" : "")}
          onClick={() => onChange(it.id)}
          title={it.name}
        >
          <span className="dot" style={{ background: it.color }} />
          <span className="swatch-name">{it.name}</span>
          {it.sub && <span className="swatch-sub">{it.sub}</span>}
        </button>
      ))}
    </div>
  );
}

export function ColorPick({ label, value, onChange, onReset }: { label: string; value: string; onChange: (v: string) => void; onReset?: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <label className="ctl color">
      <span className="ctl-label">{label}</span>
      <span className="color-row">
        <input ref={ref} type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        <code>{value}</code>
        {onReset && <button type="button" className="btn ghost" onClick={onReset}>Reset</button>}
      </span>
    </label>
  );
}
