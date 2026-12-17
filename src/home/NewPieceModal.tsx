import { useEffect, useMemo, useState } from "react";
import { BASE_RINGS, STARTERS, baseShape, blankDesign } from "../data/presets";
import { METALS, metalById } from "../data/materials";
import { SIZE_TABLE, describeSize, usToDiameter } from "../data/sizes";
import { JEWELRY_TYPES, QUICK_METALS, metalShort } from "../data/jewelry";
import { putProject, type Collection, type Project } from "../storage/projects";
import { uid } from "../data/presets";
import { UI } from "../ui/icons";
import type { Design } from "../types";

type Start = { kind: "base"; id: string } | { kind: "starter"; id: string };

const remember = (k: string, v: string) => {
  try {
    localStorage.setItem("jl.new." + k, v);
  } catch {
    /* private mode */
  }
};
const recall = (k: string, fallback: string) => {
  try {
    return localStorage.getItem("jl.new." + k) ?? fallback;
  } catch {
    return fallback;
  }
};

export const starterThumb = (id: string) => `${import.meta.env.BASE_URL}starters/${id}.webp`;

export function NewPieceModal({
  collections,
  collectionId,
  preset,
  onClose,
  onCreated,
}: {
  collections: Collection[];
  collectionId: string | null;
  preset?: Start;
  onClose(): void;
  onCreated(p: Project): void;
}) {
  const [type, setType] = useState<string>("ring");
  const [start, setStart] = useState<Start>(preset ?? { kind: "base", id: recall("base", "comfort") });
  const [startTab, setStartTab] = useState<"base" | "starter">(preset?.kind ?? "base");
  const [us, setUs] = useState<number>(+recall("us", "7"));
  const [metal, setMetal] = useState<string>(recall("metal", "y18"));
  const [name, setName] = useState<string>("");
  const [coll, setColl] = useState<string>(collectionId ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const startName =
    start.kind === "base" ? BASE_RINGS.find((b) => b.id === start.id)?.name ?? "Ring" : STARTERS.find((s) => s.id === start.id)?.name ?? "Ring";
  const placeholder = start.kind === "starter" ? startName : "Untitled ring";
  const diameter = usToDiameter(us);
  const size = describeSize(diameter);
  const groups = useMemo(() => ["Bands", "Signets", "Statement"].map((g) => ({ g, items: BASE_RINGS.filter((b) => b.group === g) })), []);

  const create = async () => {
    setBusy(true);
    let design: Design;
    if (start.kind === "starter") {
      design = (STARTERS.find((s) => s.id === start.id) ?? STARTERS[0]).make();
      design.shape.innerDiameter = diameter;
    } else {
      design = { ...blankDesign(), shape: baseShape(start.id, diameter) };
      remember("base", start.id);
    }
    design.metal = { ...design.metal, id: metal, customColor: null };
    design.name = name.trim() || placeholder;
    remember("us", String(us));
    remember("metal", metal);
    const now = Date.now();
    const p: Project = { id: uid(), name: design.name, collectionId: coll || null, design, thumbnail: null, createdAt: now, updatedAt: now };
    await putProject(p);
    onCreated(p);
  };

  return (
    <div className="jl-scrim" onClick={onClose}>
      <div className="jl-modal new-piece" role="dialog" aria-modal="true" aria-labelledby="np-title" onClick={(e) => e.stopPropagation()}>
        <div className="jl-modal__head">
          <h2 className="jl-modal__title" id="np-title">New piece</h2>
          <button className="jl-btn jl-btn--ghost jl-btn--icon" aria-label="Close" onClick={onClose}>{UI.close()}</button>
        </div>
        <div className="jl-modal__body">
          <section className="np-section">
            <h3 className="jl-label">Type of jewelry</h3>
            <div className="np-types">
              {JEWELRY_TYPES.map((t) => (
                <button key={t.id} className="jl-tile np-type" aria-pressed={type === t.id} disabled={!t.available} onClick={() => setType(t.id)}>
                  <span className="np-type__icon">{t.icon()}</span>
                  <span className="jl-tile__title">{t.name}</span>
                  <span className="jl-tile__note">{t.note}</span>
                  {!t.available && <span className="jl-badge">Soon</span>}
                </button>
              ))}
            </div>
          </section>

          <section className="np-section">
            <div className="np-row">
              <h3 className="jl-label">Start from</h3>
              <div className="jl-seg" role="group" aria-label="Start from">
                <button aria-pressed={startTab === "base"} onClick={() => setStartTab("base")}>Base shape</button>
                <button aria-pressed={startTab === "starter"} onClick={() => setStartTab("starter")}>Starter design</button>
              </div>
            </div>
            {startTab === "base" ? (
              <div className="np-bases">
                {groups.map(({ g, items }) => (
                  <div key={g} className="np-group">
                    <span className="np-group__name">{g}</span>
                    <div className="np-chips">
                      {items.map((b) => (
                        <button key={b.id} className="jl-chip" aria-pressed={start.kind === "base" && start.id === b.id} onClick={() => setStart({ kind: "base", id: b.id })}>
                          {b.name}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="np-starters">
                {STARTERS.map((s) => (
                  <button key={s.id} className="jl-tile np-starter" aria-pressed={start.kind === "starter" && start.id === s.id} onClick={() => setStart({ kind: "starter", id: s.id })}>
                    <img src={starterThumb(s.id)} alt="" loading="lazy" />
                    <span className="jl-tile__title">{s.name}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="np-section np-two">
            <label className="jl-field">
              <span className="jl-label">Ring size</span>
              <select className="jl-select" id="np-size" value={us} onChange={(e) => setUs(+e.target.value)}>
                {SIZE_TABLE.map((r) => (
                  <option key={r.us} value={r.us}>
                    US {r.us} · EU {r.eu}{r.uk ? ` · UK ${r.uk}` : ""} · {r.diameter.toFixed(1)} mm
                  </option>
                ))}
              </select>
              <span className="np-hint">Not sure? Measure your finger later in the Size tab.</span>
            </label>
            <div className="jl-field">
              <span className="jl-label">Metal</span>
              <div className="np-metals" role="group" aria-label="Metal">
                {QUICK_METALS.map((id) => {
                  const m = metalById(id);
                  return (
                    <button key={id} className="np-metal" aria-pressed={metal === id} title={m.name} onClick={() => setMetal(id)}>
                      <span className="jl-swatch" style={{ background: m.color }} />
                      <span>{metalShort(m.name)}</span>
                    </button>
                  );
                })}
              </div>
              <span className="np-hint">{METALS.length} metals and finishes in the editor.</span>
            </div>
          </section>

          <section className="np-section np-two">
            <label className="jl-field">
              <span className="jl-label">Name</span>
              <input className="jl-input" id="np-name" value={name} placeholder={placeholder} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="jl-field">
              <span className="jl-label">Collection</span>
              <select className="jl-select" id="np-collection" value={coll} onChange={(e) => setColl(e.target.value)}>
                <option value="">No collection</option>
                {collections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </label>
          </section>
        </div>
        <div className="jl-modal__foot">
          <span className="jl-readout np-summary">
            Ring · US {size.us} · {metalShort(metalById(metal).name)}
          </span>
          <div className="np-actions">
            <button className="jl-btn jl-btn--ghost" onClick={onClose}>Cancel</button>
            <button className="jl-btn jl-btn--primary" disabled={busy} onClick={create}>Create piece</button>
          </div>
        </div>
      </div>
    </div>
  );
}
