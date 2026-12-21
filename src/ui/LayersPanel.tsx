import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStore, type Tab } from "../store";
import { FILTERS } from "../geometry/filters";
import { openworkOf } from "../geometry/openwork";
import { selectedGroup } from "../geometry/stoneGroups";
import { gemById, inlayById, metalById } from "../data/materials";
import { kindInfo } from "../data/kinds";
import { CUTS } from "../gems/cuts";
import { uid } from "../data/presets";
import type { Design, Stone } from "../types";
import { UI } from "./icons";

const narrow = () => window.innerWidth <= 820;

/** Open a tab of the editor panel, as the tab bar does. */
function openTab(tab: Tab) {
  const st = useStore.getState();
  st.setUI({ tab, sheet: st.ui.sheet === "closed" ? "half" : st.ui.sheet, ...(narrow() ? { layers: false } : {}) });
}

const stoneLabel = (s: Stone) => s.name || `${CUTS.find((c) => c.id === s.cut)?.name.split(" ")[0] ?? "Stone"} ${s.size.toFixed(1)}`;

/** A stones list item: a whole group (by its first stone) or a loose stone. */
type StoneItem = { kind: "group"; group: string; ids: string[] } | { kind: "stone"; id: string };

function stoneItems(stones: Stone[]): StoneItem[] {
  const out: StoneItem[] = [];
  const seen = new Set<string>();
  for (const s of stones) {
    if (!s.group) out.push({ kind: "stone", id: s.id });
    else if (!seen.has(s.group)) {
      seen.add(s.group);
      out.push({ kind: "group", group: s.group, ids: stones.filter((x) => x.group === s.group).map((x) => x.id) });
    }
  }
  return out;
}

// ---- dragging rows to reorder (pointer events, so it works with a finger too) ----

type DropAt = { key: string; pos: "before" | "after" | "into" };
type DragState = { list: "filters" | "stones"; key: string; at: DropAt | null; y: number };

function rowAt(x: number, y: number, list: string, allowInto: boolean): DropAt | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-layer]");
  if (!el || el.dataset.list !== list) return null;
  const r = el.getBoundingClientRect();
  const f = (y - r.top) / r.height;
  const canInto = allowInto && el.dataset.into === "1";
  const pos = canInto && f > 0.3 && f < 0.7 ? "into" : f < 0.5 ? "before" : "after";
  return { key: el.dataset.layer!, pos };
}

// ---- the ⋯ menu ----

function RowMenu({ items, onClose }: { items: { label: string; danger?: boolean; run: () => void }[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("pointerdown", off, true);
    return () => window.removeEventListener("pointerdown", off, true);
  }, [onClose]);
  return (
    <div className="layer-menu" ref={ref} role="menu">
      {items.map((it) => (
        <button key={it.label} role="menuitem" className={it.danger ? "danger" : ""} onClick={() => { onClose(); it.run(); }}>{it.label}</button>
      ))}
    </div>
  );
}

function Row({
  layerKey, list, into, depth = 0, active, hidden, icon, label, sub, onClick, onToggle, menu, rename, drag, expand,
}: {
  layerKey: string;
  list?: "filters" | "stones";
  into?: boolean;
  depth?: number;
  active?: boolean;
  hidden?: boolean;
  icon?: ReactNode;
  label: string;
  sub?: string;
  onClick: (e: React.MouseEvent) => void;
  onToggle?: () => void;
  menu?: { label: string; danger?: boolean; run: () => void }[];
  rename?: (name: string) => void;
  drag?: DragState | null;
  expand?: { open: boolean; toggle: () => void };
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const startDrag = useDragStart();
  const drop = drag?.at?.key === layerKey ? drag.at.pos : null;
  return (
    <div
      className={"layer-row" + (active ? " active" : "") + (hidden ? " is-hidden" : "") + (drag?.key === layerKey ? " dragging" : "") + (drop ? " drop-" + drop : "")}
      style={{ paddingLeft: 6 + depth * 18 }}
      data-layer={layerKey}
      data-list={list}
      data-into={into ? "1" : undefined}
    >
      {list ? (
        <span className="layer-grip" title="Drag to reorder" onPointerDown={(e) => startDrag(e, list, layerKey)}>{UI.grip()}</span>
      ) : <span className="layer-grip placeholder" />}
      {expand ? (
        <button className={"layer-caret" + (expand.open ? " open" : "")} aria-label={expand.open ? "Collapse" : "Expand"} onClick={expand.toggle}>{UI.caret()}</button>
      ) : null}
      {icon && <span className="layer-icon">{icon}</span>}
      {editing && rename ? (
        <input
          className="layer-name-input"
          autoFocus
          defaultValue={label}
          onBlur={(e) => { rename(e.target.value.trim()); setEditing(false); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setEditing(false);
          }}
        />
      ) : (
        <button className="layer-name" onClick={onClick} onDoubleClick={() => rename && setEditing(true)} title={rename ? "Double-tap to rename" : undefined}>
          <span className="layer-label">{label}</span>
          {sub && <span className="layer-sub">{sub}</span>}
        </button>
      )}
      {onToggle && (
        <button className="layer-btn" aria-label={hidden ? "Show" : "Hide"} title={hidden ? "Show" : "Hide"} onClick={onToggle}>{hidden ? UI.eyeOff() : UI.eye()}</button>
      )}
      {menu && (
        <span className="layer-more">
          <button className="layer-btn" aria-label="More" title="More" onClick={() => setMenuOpen((o) => !o)}>{UI.more()}</button>
          {menuOpen && <RowMenu items={[...(rename ? [{ label: "Rename", run: () => setEditing(true) }] : []), ...menu]} onClose={() => setMenuOpen(false)} />}
        </span>
      )}
    </div>
  );
}

// the drag state lives at the top of the panel; rows reach it through this
let startDragImpl: (e: React.PointerEvent, list: "filters" | "stones", key: string) => void = () => {};
const useDragStart = () => startDragImpl;

/** Move the dragged stones before/after a row, or into a group. */
function dropStones(d: Design, key: string, at: DropAt) {
  const isGroup = (k: string) => k.startsWith("g:");
  const idsOf = (k: string) => (isGroup(k) ? d.stones.filter((s) => s.group === k.slice(2)).map((s) => s.id) : [k.slice(2)]);
  const moving = idsOf(key);
  if (!moving.length) return;
  const target = idsOf(at.key);
  if (target.some((t) => moving.includes(t))) return;
  const moved = d.stones.filter((s) => moving.includes(s.id));
  const rest = d.stones.filter((s) => !moving.includes(s.id));
  // a single stone dropped into a group, or on one of its stones, joins it; anywhere else it leaves its group
  if (!isGroup(key)) {
    const targetStone = d.stones.find((s) => s.id === target[0]);
    const joinGroup = at.pos === "into" || (!isGroup(at.key) && targetStone?.group) ? targetStone?.group : undefined;
    for (const s of moved) {
      if (joinGroup) { s.group = joinGroup; s.groupName = targetStone!.groupName; }
      else if (s.group) { delete s.group; delete s.groupName; }
    }
  }
  let i: number;
  if (at.pos === "before") i = rest.findIndex((s) => s.id === target[0]);
  else {
    const last = Math.max(...target.map((t) => rest.findIndex((s) => s.id === t)));
    i = last + 1;
  }
  if (i < 0) i = rest.length;
  rest.splice(i, 0, ...moved);
  d.stones = rest;
}

export function LayersPanel() {
  const open = useStore((s) => s.ui.layers);
  const design = useStore((s) => s.design);
  const tab = useStore((s) => s.ui.tab);
  const selectedStone = useStore((s) => s.selectedStone);
  const selectedFilter = useStore((s) => s.selectedFilter);
  const picked = useStore((s) => s.picked);
  const mutate = useStore((s) => s.mutate);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  startDragImpl = (e, list, key) => {
    e.preventDefault();
    e.stopPropagation();
    const st: DragState = { list, key, at: null, y: e.clientY };
    dragRef.current = st;
    setDrag(st);
    const move = (ev: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;
      const at = rowAt(ev.clientX, ev.clientY, cur.list, cur.list === "stones" && !cur.key.startsWith("g:"));
      const next = { ...cur, at: at && at.key !== cur.key ? at : null, y: ev.clientY };
      dragRef.current = next;
      setDrag(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      const cur = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!cur?.at) return;
      const at = cur.at;
      if (cur.list === "filters") {
        mutate((d) => {
          const from = d.filters.findIndex((f) => f.id === cur.key);
          if (from < 0) return;
          const [f] = d.filters.splice(from, 1);
          let to = d.filters.findIndex((q) => q.id === at.key);
          if (to < 0) return void d.filters.splice(from, 0, f);
          if (at.pos === "after") to++;
          d.filters.splice(to, 0, f);
        });
      } else {
        mutate((d) => dropStones(d, cur.key, at));
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const close = () => {
    useStore.getState().setUI({ layers: false });
    if (!narrow()) localStorage.setItem("jl.layers", "0");
  };
  if (!open) return null;

  const st = useStore.getState;
  const selGroup = selectedGroup(design.stones, selectedStone);
  const ow = openworkOf(design.shape);
  const items = stoneItems(design.stones);
  const pickOrSelect = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey || e.metaKey || e.ctrlKey || st().ui.multi) st().togglePick(id);
    else st().select(id);
    openTab("stones");
  };
  const deleteStones = (ids: string[]) => {
    mutate((d) => void (d.stones = d.stones.filter((s) => !ids.includes(s.id))));
    st().select(null);
  };
  const duplicateStones = (ids: string[], asGroup: boolean) => {
    const g = asGroup ? uid() : undefined;
    const copies = design.stones.filter((s) => ids.includes(s.id)).map((s) => ({ ...structuredClone(s), id: uid(), u: (s.u + 0.04) % 1, ...(g ? { group: g } : {}) }));
    mutate((d) => void d.stones.push(...copies));
    st().select(copies[0].id);
  };
  const setHidden = (ids: string[], hidden: boolean) =>
    mutate((d) => {
      for (const s of d.stones) if (ids.includes(s.id)) s.hidden = hidden || undefined;
    });

  return (
    <>
      <div className="layers-backdrop" onClick={close} />
      <div className="layers-panel" role="dialog" aria-label="Layers">
        <div className="layers-head">
          <span className="layers-title">{UI.layers()} Layers</span>
          <button className="icon-btn" aria-label="Close layers" onClick={close}>{UI.close()}</button>
        </div>
        <div className="layers-body">
          <div className="layers-section">Base</div>
          <Row
            layerKey="base"
            active={tab === "shape" && !selectedStone && !selectedFilter && !picked.length}
            icon={<span className="dot" style={{ background: design.metal.customColor ?? metalById(design.metal.id).color }} />}
            label={kindInfo(design).name}
            sub={metalById(design.metal.id).name}
            onClick={() => { st().select(null); st().selectFilter(null); openTab("shape"); }}
          />
          {ow.enabled && (
            <Row
              layerKey="openwork"
              depth={1}
              label="Openwork"
              sub={ow.frame === "none" ? undefined : ow.frame[0].toUpperCase() + ow.frame.slice(1) + " frame"}
              onClick={() => { st().select(null); openTab("shape"); }}
            />
          )}
          {design.inlays.map((inl, i) => (
            <Row
              key={inl.id}
              layerKey={"inlay:" + inl.id}
              depth={1}
              icon={<span className="dot" style={{ background: inl.color ?? inlayById(inl.material).color }} />}
              label={`Inlay ${i + 1}`}
              sub={inlayById(inl.material).name}
              onClick={() => { st().select(null); openTab("material"); }}
              menu={[{ label: "Delete", danger: true, run: () => mutate((d) => void (d.inlays = d.inlays.filter((q) => q.id !== inl.id))) }]}
            />
          ))}

          <div className="layers-section">Filters <span className="layers-count">{design.filters.length}</span></div>
          {design.filters.length === 0 && <button className="layers-empty" onClick={() => openTab("filters")}>Add a filter…</button>}
          {design.filters.map((f) => {
            const def = FILTERS[f.type];
            return (
              <Row
                key={f.id}
                layerKey={f.id}
                list="filters"
                drag={drag?.list === "filters" ? drag : null}
                active={selectedFilter === f.id && tab === "filters"}
                hidden={!f.enabled}
                icon={<span className="layer-glyph">{def?.icon}</span>}
                label={f.name || def?.name || f.type}
                onClick={() => { st().selectFilter(f.id); openTab("filters"); }}
                onToggle={() => mutate((d) => {
                  const x = d.filters.find((q) => q.id === f.id);
                  if (x) x.enabled = !x.enabled;
                })}
                rename={(name) => mutate((d) => {
                  const x = d.filters.find((q) => q.id === f.id);
                  if (x) x.name = name || undefined;
                })}
                menu={[
                  { label: "Duplicate", run: () => mutate((d) => {
                    const i = d.filters.findIndex((q) => q.id === f.id);
                    d.filters.splice(i + 1, 0, { ...structuredClone(f), id: uid() });
                  }) },
                  { label: "Delete", danger: true, run: () => mutate((d) => void (d.filters = d.filters.filter((q) => q.id !== f.id))) },
                ]}
              />
            );
          })}

          <div className="layers-section">Stones <span className="layers-count">{design.stones.length}</span></div>
          {design.stones.length === 0 && <button className="layers-empty" onClick={() => openTab("stones")}>Add stones…</button>}
          {items.map((it) => {
            if (it.kind === "stone") {
              const s = design.stones.find((x) => x.id === it.id)!;
              return (
                <Row
                  key={s.id}
                  layerKey={"s:" + s.id}
                  list="stones"
                  drag={drag?.list === "stones" ? drag : null}
                  active={selectedStone === s.id || picked.includes(s.id)}
                  hidden={s.hidden}
                  icon={<span className="dot" style={{ background: s.color ?? gemById(s.gem).color }} />}
                  label={stoneLabel(s)}
                  sub={gemById(s.gem).name}
                  onClick={(e) => pickOrSelect(e, s.id)}
                  onToggle={() => setHidden([s.id], !s.hidden)}
                  rename={(name) => mutate((d) => {
                    const x = d.stones.find((q) => q.id === s.id);
                    if (x) x.name = name || undefined;
                  })}
                  menu={[
                    { label: "Duplicate", run: () => duplicateStones([s.id], false) },
                    { label: "Delete", danger: true, run: () => deleteStones([s.id]) },
                  ]}
                />
              );
            }
            const members = design.stones.filter((x) => it.ids.includes(x.id));
            const first = members[0];
            const allHidden = members.every((m) => m.hidden);
            const isOpen = !!openGroups[it.group];
            return (
              <div key={it.group}>
                <Row
                  layerKey={"g:" + it.group}
                  list="stones"
                  into
                  drag={drag?.list === "stones" ? drag : null}
                  active={selGroup === it.group || it.ids.every((id) => picked.includes(id))}
                  hidden={allHidden}
                  icon={<span className="dot" style={{ background: first.color ?? gemById(first.gem).color }} />}
                  label={first.groupName || "Group"}
                  sub={`${members.length} stones`}
                  expand={{ open: isOpen, toggle: () => setOpenGroups((o) => ({ ...o, [it.group]: !isOpen })) }}
                  onClick={(e) => pickOrSelect(e, first.id)}
                  onToggle={() => setHidden(it.ids, !allHidden)}
                  rename={(name) => mutate((d) => {
                    for (const x of d.stones) if (x.group === it.group) x.groupName = name || "Group";
                  })}
                  menu={[
                    { label: "Duplicate", run: () => duplicateStones(it.ids, true) },
                    { label: "Ungroup", run: () => mutate((d) => {
                      for (const x of d.stones) if (x.group === it.group) { delete x.group; delete x.groupName; }
                    }) },
                    { label: "Delete group", danger: true, run: () => deleteStones(it.ids) },
                  ]}
                />
                {isOpen && members.map((s) => (
                  <Row
                    key={s.id}
                    layerKey={"s:" + s.id}
                    list="stones"
                    depth={1}
                    drag={drag?.list === "stones" ? drag : null}
                    active={selGroup === it.group || picked.includes(s.id)}
                    hidden={s.hidden}
                    icon={<span className="dot" style={{ background: s.color ?? gemById(s.gem).color }} />}
                    label={stoneLabel(s)}
                    sub={gemById(s.gem).name}
                    onClick={(e) => pickOrSelect(e, s.id)}
                    onToggle={() => setHidden([s.id], !s.hidden)}
                    rename={(name) => mutate((d) => {
                      const x = d.stones.find((q) => q.id === s.id);
                      if (x) x.name = name || undefined;
                    })}
                    menu={[
                      { label: "Take out of the group", run: () => mutate((d) => {
                        const x = d.stones.find((q) => q.id === s.id);
                        if (x) { delete x.group; delete x.groupName; }
                      }) },
                      { label: "Delete", danger: true, run: () => deleteStones([s.id]) },
                    ]}
                  />
                ))}
              </div>
            );
          })}
          <p className="layers-hint">Drag <span className="layers-hint-grip">{UI.grip()}</span> to reorder. Drop a stone on a group to add it. Double-tap a name to rename it.</p>
        </div>
      </div>
    </>
  );
}

/** The button that opens the layers panel. */
export function LayersButton() {
  const open = useStore((s) => s.ui.layers);
  return (
    <button
      className={"fab layers-fab" + (open ? " active" : "")}
      title="Layers"
      aria-label="Layers"
      aria-pressed={open}
      onClick={() => {
        useStore.getState().setUI({ layers: !open });
        if (!narrow()) localStorage.setItem("jl.layers", open ? "0" : "1");
      }}
    >
      {UI.layers()}
    </button>
  );
}

