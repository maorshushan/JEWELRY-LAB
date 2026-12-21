import { openGuide } from "../ui/Info";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  deleteCollection,
  deleteProject,
  exportBackup,
  importBackup,
  listCollections,
  listProjects,
  putCollection,
  putProject,
  type Collection,
  type Project,
} from "../storage/projects";
import { STARTERS, uid } from "../data/presets";
import { kindInfo } from "../data/kinds";
import { metalById } from "../data/materials";
import { metalShort } from "../data/jewelry";
import { openPiece } from "../nav";
import { UI } from "../ui/icons";
import { NewPieceModal, starterThumb } from "./NewPieceModal";
import { downloadPiece, FILE_EXT, importPieceFile } from "../storage/pieceFile";
import { showInstall, usePwa } from "../pwa";

type Filter = "all" | "unsorted" | string;
type Sort = "recent" | "name";

function ago(t: number) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  if (s < 604800) return `${Math.floor(s / 86400)} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function useArm() {
  const [armed, setArmed] = useState<string | null>(null);
  const arm = (id: string) => {
    setArmed(id);
    setTimeout(() => setArmed((a) => (a === id ? null : a)), 3000);
  };
  return [armed, arm, () => setArmed(null)] as const;
}

export function Home() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem("jl.sort") as Sort) || "recent");
  const [query, setQuery] = useState("");
  const [showNew, setShowNew] = useState<null | { preset?: { kind: "starter"; id: string } }>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renamingColl, setRenamingColl] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [armed, arm, disarm] = useArm();
  const fileRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(async () => {
    setProjects(await listProjects());
    setCollections((await listCollections()).sort((a, b) => a.createdAt - b.createdAt));
  }, []);
  useEffect(() => {
    reload();
    document.title = "JEWELRY LAB · by Maor Shushan";
  }, [reload]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);
  useEffect(() => localStorage.setItem("jl.sort", sort), [sort]);

  const all = projects ?? [];
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all
      .filter((p) => filter === "all" || (filter === "unsorted" ? !p.collectionId : p.collectionId === filter))
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => (sort === "name" ? a.name.localeCompare(b.name) : b.updatedAt - a.updatedAt));
  }, [all, filter, query, sort]);
  const currentColl = collections.find((c) => c.id === filter) ?? null;
  const count = (f: Filter) => all.filter((p) => (f === "all" ? true : f === "unsorted" ? !p.collectionId : p.collectionId === f)).length;
  const empty = projects !== null && all.length === 0;

  const newCollection = async () => {
    const c = { id: uid(), name: `Collection ${collections.length + 1}`, createdAt: Date.now() };
    await putCollection(c);
    await reload();
    setFilter(c.id);
    setRenamingColl(true);
  };
  const backup = () => {
    const blob = new Blob([exportBackup(all, collections)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `jewelry-lab-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  /** Open a .jlab piece (adds it and opens it), or restore a backup file. */
  const openFile = async (f: File) => {
    try {
      const text = await f.text();
      let data: { app?: string } | null = null;
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error(`“${f.name}” isn't a JEWELRY LAB file.`);
      }
      if (data?.app === "ring-studio") {
        const n = await importBackup(text);
        setNote(`Restored ${n} ${n === 1 ? "piece" : "pieces"}.`);
        reload();
        return;
      }
      const p = await importPieceFile(f, currentColl?.id ?? null);
      openPiece(p);
    } catch (err) {
      setNote(err instanceof Error ? err.message : `“${f.name}” couldn't be opened.`);
    }
  };
  const [dropping, setDropping] = useState(false);
  const canInstall = usePwa((s) => !!s.method && !s.installed);

  return (
    <div
      className={"home" + (dropping ? " home--drop" : "")}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        const f = e.dataTransfer.files?.[0];
        if (f) openFile(f);
      }}
    >
      <header className="home-bar">
        <div className="home-logo">
          <img className="jl-logo" src={import.meta.env.BASE_URL + "brand/jl-wordmark-credit.svg"} alt="JEWELRY LAB by Maor Shushan" width={328} height={56} />
        </div>
        <div className="home-bar__actions">
          {canInstall && <button className="jl-btn jl-btn--ghost" onClick={showInstall} title="Install JEWELRY LAB as an app">{UI.app()}<span className="hide-sm">Install app</span></button>}
          <button className="jl-btn jl-btn--ghost" onClick={() => openGuide()} title="How pieces are made and what each part is called">{UI.book()}<span className="hide-sm">Guide</span></button>
          <button className="jl-btn jl-btn--ghost hide-sm" onClick={backup} disabled={!all.length} title="Download all pieces as a file">{UI.download()}Backup</button>
          <button className="jl-btn jl-btn--ghost" onClick={() => fileRef.current?.click()} title={`Open a ${FILE_EXT} file or restore a backup`}>{UI.upload()}<span className="hide-sm">Open</span></button>
          <input ref={fileRef} type="file" accept={`${FILE_EXT},application/json,.json`} hidden onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) openFile(f);
          }} />
          <button className="jl-btn jl-btn--primary" onClick={() => setShowNew({})} aria-label="New piece">{UI.plus()}<span className="hide-sm">New piece</span></button>
        </div>
      </header>

      <main className="home-main jl-grid-bg">
        {empty ? (
          <section className="home-hero">
            <div className="home-hero__text">
              <h1 className="home-display">Design a ring, down to the tenth of a millimetre.</h1>
              <p className="home-lead">Shape a band, stack filters like liquid metal or crystal facets, set stones, and export a model ready for printing or casting. Everything stays in this browser.</p>
              <div className="home-hero__cta">
                <button className="jl-btn jl-btn--primary jl-btn--lg" onClick={() => setShowNew({})}>{UI.plus()}New piece</button>
                <button className="jl-btn jl-btn--lg" onClick={() => fileRef.current?.click()}>{UI.upload()}Open a file</button>
              </div>
            </div>
            <div className="home-hero__art">
              <img src={starterThumb("solitaire")} alt="A platinum solitaire ring rendered in JEWELRY LAB" />
              <span className="jl-readout home-hero__tag"><b>Pt 950</b> US 7 · 1.07 ct · 5.00 g</span>
            </div>
          </section>
        ) : (
          <section className="home-pieces">
            <div className="home-head">
              <div>
                {currentColl && renamingColl ? (
                  <input
                    className="jl-input home-coll-input"
                    id="coll-name"
                    autoFocus
                    defaultValue={currentColl.name}
                    onFocus={(e) => e.target.select()}
                    onBlur={async (e) => {
                      await putCollection({ ...currentColl, name: e.target.value.trim() || currentColl.name });
                      setRenamingColl(false);
                      reload();
                    }}
                    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  />
                ) : (
                  <h1 className="home-title">{currentColl ? currentColl.name : filter === "unsorted" ? "Not in a collection" : "Your pieces"}</h1>
                )}
                <p className="home-count jl-num">
                  {visible.length} {visible.length === 1 ? "piece" : "pieces"}
                  {filter === "all" && collections.length > 0 && ` · ${collections.length} ${collections.length === 1 ? "collection" : "collections"}`}
                </p>
              </div>
              {currentColl && (
                <div className="home-head__actions">
                  <button className="jl-btn jl-btn--sm" onClick={() => setRenamingColl(true)}>Rename</button>
                  <button
                    className="jl-btn jl-btn--sm jl-btn--danger"
                    title="Pieces in it move to No collection"
                    onClick={async () => {
                      if (armed !== "coll") return arm("coll");
                      await deleteCollection(currentColl.id);
                      disarm();
                      setFilter("all");
                      reload();
                    }}
                  >
                    {armed === "coll" ? "Delete collection?" : "Delete"}
                  </button>
                </div>
              )}
            </div>

            <div className="home-tools">
              <div className="home-filters" role="group" aria-label="Collections">
                <button className="jl-chip" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All <span className="jl-num">{count("all")}</span></button>
                {collections.map((c) => (
                  <button key={c.id} className="jl-chip" aria-pressed={filter === c.id} onClick={() => { setFilter(c.id); setRenamingColl(false); }}>
                    {UI.folder()}{c.name} <span className="jl-num">{count(c.id)}</span>
                  </button>
                ))}
                {collections.length > 0 && count("unsorted") > 0 && (
                  <button className="jl-chip" aria-pressed={filter === "unsorted"} onClick={() => setFilter("unsorted")}>No collection <span className="jl-num">{count("unsorted")}</span></button>
                )}
                <button className="jl-chip home-newcoll" onClick={newCollection}>{UI.plus()}Collection</button>
              </div>
              <div className="home-tools__right">
                <label className="home-search">
                  {UI.search()}
                  <input className="jl-input" id="search" type="search" placeholder="Search pieces" value={query} onChange={(e) => setQuery(e.target.value)} />
                </label>
                <div className="jl-seg" role="group" aria-label="Sort">
                  <button aria-pressed={sort === "recent"} onClick={() => setSort("recent")}>Recent</button>
                  <button aria-pressed={sort === "name"} onClick={() => setSort("name")}>A–Z</button>
                </div>
              </div>
            </div>

            <div className="home-grid">
              {filter !== "unsorted" && !query && (
                <button className="home-newcard" onClick={() => setShowNew({})}>
                  <span className="home-newcard__plus">{UI.plus()}</span>
                  <span>New piece</span>
                </button>
              )}
              {visible.map((p) => {
                const kinfo = kindInfo(p.design);
                const coll = collections.find((c) => c.id === p.collectionId);
                return (
                  <article key={p.id} className="jl-project home-card">
                    <button className="jl-project__thumb home-card__open" onClick={() => openPiece(p)} aria-label={`Open ${p.name}`}>
                      {p.thumbnail && <img src={p.thumbnail} alt="" />}
                    </button>
                    <div className="jl-project__body">
                      {renaming === p.id ? (
                        <input
                          className="jl-input"
                          id={"rename-" + p.id}
                          autoFocus
                          defaultValue={p.name}
                          onFocus={(e) => e.target.select()}
                          onBlur={async (e) => {
                            const name = e.target.value.trim() || p.name;
                            await putProject({ ...p, name, design: { ...p.design, name } });
                            setRenaming(null);
                            reload();
                          }}
                          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                        />
                      ) : (
                        <button className="jl-project__name home-card__name" onClick={() => openPiece(p)}>{p.name}</button>
                      )}
                      <span className="jl-project__meta">{kinfo.name} · {kinfo.short(p.design.shape.innerDiameter)} · {metalShort(metalById(p.design.metal.id).name)}</span>
                      <span className="jl-project__meta">{filter === "all" && coll ? `${coll.name} · ` : ""}{ago(p.updatedAt)}</span>
                    </div>
                    <div className="home-card__menu" onPointerDown={(e) => e.stopPropagation()}>
                      <button className="jl-btn jl-btn--ghost jl-btn--icon jl-btn--sm" aria-label={`More actions for ${p.name}`} aria-expanded={menu === p.id} onClick={() => setMenu(menu === p.id ? null : p.id)}>{UI.more()}</button>
                      {menu === p.id && (
                        <div className="home-menu" role="menu">
                          <button role="menuitem" onClick={() => { setRenaming(p.id); setMenu(null); }}>Rename</button>
                          <button role="menuitem" onClick={async () => {
                            const now = Date.now();
                            await putProject({ ...p, id: uid(), name: p.name + " copy", design: { ...p.design, name: p.name + " copy" }, createdAt: now, updatedAt: now });
                            setMenu(null);
                            reload();
                          }}>Duplicate</button>
                          <button role="menuitem" onClick={() => { downloadPiece(p.design, p.thumbnail); setMenu(null); }}>Download {FILE_EXT} file</button>
                          <label className="home-menu__move">
                            <span>Move to</span>
                            <select className="jl-select" id={"move-" + p.id} value={p.collectionId ?? ""} onChange={async (e) => {
                              await putProject({ ...p, collectionId: e.target.value || null });
                              setMenu(null);
                              reload();
                            }}>
                              <option value="">No collection</option>
                              {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                          </label>
                          <button role="menuitem" className="danger" onClick={async () => {
                            if (armed !== p.id) return arm(p.id);
                            await deleteProject(p.id);
                            disarm();
                            setMenu(null);
                            reload();
                          }}>{armed === p.id ? "Tap again to delete" : "Delete"}</button>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
              {projects !== null && !visible.length && (query || filter !== "all") && (
                <p className="home-empty">{query ? `No pieces match “${query}”.` : "No pieces here yet. Create one, or move pieces here from their menu."}</p>
              )}
            </div>
          </section>
        )}

        <section className="home-starters">
          <div className="home-starters__head">
            <h2 className="home-h2">Start from a design</h2>
            <p className="home-sub">Ten ready-made pieces to remix. Pick one, then choose your size and metal.</p>
          </div>
          <div className="home-starters__row">
            {STARTERS.map((s) => (
              <button key={s.id} className="home-starter" onClick={() => setShowNew({ preset: { kind: "starter", id: s.id } })}>
                <img src={starterThumb(s.id)} alt="" loading="lazy" />
                <span>{s.name}</span>
              </button>
            ))}
          </div>
        </section>

        {note && (
          <p className="home-note" role="status">
            {note} <button className="jl-btn jl-btn--ghost jl-btn--sm" onClick={() => setNote(null)}>Dismiss</button>
          </p>
        )}
      </main>

      <footer className="home-foot">
        <span>JEWELRY LAB · by Maor Shushan</span>
        <span>Your pieces are stored in this browser only. Use Backup, or download a piece as a {FILE_EXT} file, to keep a copy.</span>
        <a href="https://github.com/maorshushan/jewelry-lab" target="_blank" rel="noreferrer">Source on GitHub</a>
      </footer>

      {showNew && (
        <NewPieceModal
          collections={collections}
          collectionId={currentColl?.id ?? null}
          preset={showNew.preset}
          onClose={() => setShowNew(null)}
          onCreated={(p) => openPiece(p, true)}
        />
      )}
    </div>
  );
}
