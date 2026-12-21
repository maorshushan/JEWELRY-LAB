import { Info } from "./Info";
import { isPlateKind, kindOf } from "../data/kinds";
import { useState } from "react";
import { useStore } from "../store";
import { FILTERS, FILTER_ORDER, REGION_PARAMS, type ParamDef } from "../geometry/filters";
import { makeFilter } from "../data/presets";
import { Section, Seed, Select, Slider, TextInput, Toggle } from "./controls";
import { StampSourceControl } from "./StampSource";
import type { FilterInstance, ParamValue } from "../types";

export function ParamControl({ def, value, onChange, params, setParams }: {
  def: ParamDef;
  value: ParamValue;
  onChange: (v: ParamValue) => void;
  params?: Record<string, ParamValue>;
  setParams?: (patch: Record<string, ParamValue>) => void;
}) {
  switch (def.type) {
    case "range":
      return <Slider label={def.label} value={Number(value)} min={def.min} max={def.max} step={def.step} unit={def.unit} onChange={onChange} />;
    case "toggle":
      return <Toggle label={def.label} value={!!value} onChange={onChange} />;
    case "select":
      return <Select label={def.label} value={String(value)} options={def.options} onChange={onChange} />;
    case "seed":
      return <Seed label={def.label} value={Number(value)} onChange={onChange} />;
    case "text":
      return <TextInput label={def.label} value={String(value)} onChange={onChange} />;
    case "stamp-source":
      return (
        <StampSourceControl
          label={def.label}
          value={String(value)}
          mask={String(params?.[def.maskKey] ?? "")}
          onChange={(patch) => (setParams ? setParams(patch) : onChange(patch[def.key] ?? value))}
        />
      );
    case "hidden":
      return null;
  }
}


/** Filters with their own entry in the jewellery guide. */
const FILTER_INFO: Record<string, string> = { hammered: "hammered", milgrain: "milgrain", pattern: "engraving", floral: "engraving", stamp: "engraving" };

function FilterCard({ f, index, count }: { f: FilterInstance; index: number; count: number }) {
  const def = FILTERS[f.type];
  const mutate = useStore((s) => s.mutate);
  const selected = useStore((s) => s.selectedFilter === f.id);
  const [showRegion, setShowRegion] = useState(false);
  const plate = useStore((s) => isPlateKind(kindOf(s.design)));
  if (!def) return null;
  const upd = (fn: (x: FilterInstance) => void, key?: string) =>
    mutate((d) => {
      const x = d.filters.find((q) => q.id === f.id);
      if (x) fn(x);
    }, key);
  const move = (dir: number) =>
    mutate((d) => {
      const i = d.filters.findIndex((q) => q.id === f.id);
      const j = i + dir;
      if (j < 0 || j >= d.filters.length) return;
      [d.filters[i], d.filters[j]] = [d.filters[j], d.filters[i]];
    });
  const visible = def.params.filter((p) => p.type !== "hidden" && (!p.only || p.only === (plate ? "plate" : "band")) && (p.type !== "text" || !p.showIf || String(f.params[p.showIf[0]]) === p.showIf[1]));
  return (
    <div className={"filter-card" + (selected ? " open" : "") + (f.enabled ? "" : " disabled")}>
      <div className="filter-head" onClick={() => useStore.getState().selectFilter(selected ? null : f.id)}>
        <span className="filter-icon">{def.icon}</span>
        <span className="filter-name">{def.name}{FILTER_INFO[f.type] && <Info id={FILTER_INFO[f.type]} />}</span>
        <span className="filter-actions" onClick={(e) => e.stopPropagation()}>
          <button className="icon-btn" title="Move up" disabled={index === 0} onClick={() => move(-1)}>↑</button>
          <button className="icon-btn" title="Move down" disabled={index === count - 1} onClick={() => move(1)}>↓</button>
          <button className="icon-btn" title={f.enabled ? "Hide" : "Show"} onClick={() => upd((x) => void (x.enabled = !x.enabled))}>
            {f.enabled ? "On" : "Off"}
          </button>
          <button className="icon-btn danger" title="Remove" onClick={() => mutate((d) => void (d.filters = d.filters.filter((q) => q.id !== f.id)))}>✕</button>
        </span>
      </div>
      {selected && (
        <div className="filter-body">
          <p className="blurb">{def.blurb}</p>
          {f.type === "stamp" && <MoveStampToggle />}
          {visible.map((p) => (
            <ParamControl
              key={p.key}
              def={p}
              value={f.params[p.key] ?? p.default}
              params={f.params}
              onChange={(v) => upd((x) => void (x.params[p.key] = v), f.id + p.key)}
              setParams={(patch) => upd((x) => void Object.assign(x.params, patch))}
            />
          ))}
          <button className="btn link" onClick={() => setShowRegion(!showRegion)}>
            {showRegion ? "▾" : "▸"} Region: {Number(f.params.regionSpan) >= 359.5 ? "all the way round" : `${f.params.regionSpan}° around ${f.params.regionCenter}°`}
            {!plate && f.params.regionAcross && f.params.regionAcross !== "all" ? ` · ${ACROSS_LABEL[String(f.params.regionAcross)] ?? ""}` : ""}
          </button>
          {showRegion && (
            <div className="region">
              <div className="chips small">
                {[
                  ["Whole ring", 90, 360],
                  ["Top", 90, 120],
                  ["Bottom", 270, 120],
                  ["Left", 180, 140],
                  ["Right", 0, 140],
                ].map(([label, c, s]) => (
                  <button key={label} className="chip" onClick={() => upd((x) => { x.params.regionCenter = c; x.params.regionSpan = s; })}>
                    {label}
                  </button>
                ))}
              </div>
              {!plate && <div className="chips small">
                {Object.entries(ACROSS_LABEL).map(([id, label]) => (
                  <button key={id} className={"chip" + ((f.params.regionAcross ?? "all") === id ? " active" : "")} onClick={() => upd((x) => void (x.params.regionAcross = id))}>{label}</button>
                ))}
              </div>}
              {REGION_PARAMS.filter((p) => !p.only || p.only === (plate ? "plate" : "band")).filter((p) => p.key !== "regionAcross" && (p.key !== "regionAcrossWidth" || (f.params.regionAcross ?? "all") !== "all")).map((p) => (
                <ParamControl key={p.key} def={p} value={f.params[p.key] ?? (p as { default: number }).default} onChange={(v) => upd((x) => void (x.params[p.key] = v), f.id + p.key)} />
              ))}
            </div>
          )}
          <div className="row">
            <button className="btn ghost" onClick={() => mutate((d) => {
              const i = d.filters.findIndex((q) => q.id === f.id);
              d.filters.splice(i + 1, 0, { ...structuredClone(f), id: Math.random().toString(36).slice(2, 10) });
            })}>Duplicate</button>
            <button className="btn ghost" onClick={() => upd((x) => void (x.params = makeFilter(x.type).params))}>Reset</button>
          </div>
        </div>
      )}
    </div>
  );
}

const ACROSS_LABEL: Record<string, string> = { all: "Whole width", centre: "Centre strip", edges: "Both edges", front: "Front edge", back: "Back edge" };

export function FiltersPanel() {
  const filters = useStore((s) => s.design.filters);
  const animate = useStore((s) => s.ui.animate);
  const mutate = useStore((s) => s.mutate);
  const plate = useStore((s) => isPlateKind(kindOf(s.design)));
  const hasAnimated = filters.some((f) => f.enabled && FILTERS[f.type]?.animated);
  const add = (type: string) => {
    const f = makeFilter(type, { seed: Math.floor(Math.random() * 999) });
    mutate((d) => void d.filters.push(f));
    useStore.getState().selectFilter(f.id);
  };
  return (
    <div className="panel">
      <Section
        info="filters"
        title={`Filter stack (${filters.length})`}
        right={hasAnimated ? (
          <button className={"btn small" + (animate ? " active" : "")} onClick={() => useStore.getState().setUI({ animate: !animate })}>
            {animate ? "⏸ Live flow" : "▶ Live flow"}
          </button>
        ) : undefined}
      >
        {!filters.length && <p className="empty">No filters yet. Add one below. Filters stack from top to bottom, so order changes the result.</p>}
        {filters.map((f, i) => <FilterCard key={f.id} f={f} index={i} count={filters.length} />)}
      </Section>
      <Section title="Add a filter">
        <div className="filter-grid">
          {FILTER_ORDER.filter((t) => !plate || FILTERS[t].plate).map((t) => {
            const def = FILTERS[t];
            return (
              <button key={t} className="filter-tile" onClick={() => add(t)}>
                <span className="tile-icon">{def.icon}</span>
                <span className="tile-name">{def.name}</span>
                <span className="tile-blurb">{def.blurb}</span>
              </button>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

function MoveStampToggle() {
  const on = useStore((s) => s.ui.moveStamp);
  return (
    <button className={"btn" + (on ? " active" : "")} onClick={() => useStore.getState().setUI({ moveStamp: !on })}>
      {on ? "Done moving" : "Drag it on the piece"}
    </button>
  );
}
