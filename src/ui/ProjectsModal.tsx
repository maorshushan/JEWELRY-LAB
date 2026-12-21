import { useCallback, useEffect, useState } from "react";
import { kindInfo } from "../data/kinds";
import { useStore } from "../store";
import { useRuntime } from "../runtime";
import { thumbnail } from "../export/exporters";
import { STARTERS, blankDesign, uid } from "../data/presets";
import {
  deleteCollection, deleteProject, exportBackup, importBackup, listCollections, listProjects, putCollection, putProject,
  type Collection, type Project,
} from "../storage/projects";

export async function saveCurrent(asNew = false, collectionId?: string | null) {
  const st = useStore.getState();
  const gl = useRuntime.getState().gl;
  const now = Date.now();
  let existing: Project | undefined;
  if (!asNew && st.projectId) existing = (await listProjects()).find((p) => p.id === st.projectId);
  const p: Project = {
    id: existing && !asNew ? existing.id : uid(),
    name: st.design.name || kindInfo(st.design).untitled,
    collectionId: collectionId !== undefined ? collectionId : existing?.collectionId ?? null,
    design: st.design,
    thumbnail: gl ? thumbnail(gl) : null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  await putProject(p);
  st.setProject(p.id);
  st.markSaved();
  return p;
}

export function ProjectsModal() {
  const show = useStore((s) => s.ui.showProjects);
  const projectId = useStore((s) => s.projectId);
  const [projects, setProjects] = useState<Project[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [filter, setFilter] = useState<string>("all"); // all | unsorted | collection id
  const [renaming, setRenaming] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null); // two-tap delete confirmation
  const [note, setNote] = useState<string | null>(null);
  const arm = (id: string) => {
    setArmed(id);
    setTimeout(() => setArmed((a) => (a === id ? null : a)), 3000);
  };
  const reload = useCallback(async () => {
    setProjects((await listProjects()).sort((a, b) => b.updatedAt - a.updatedAt));
    setCollections((await listCollections()).sort((a, b) => a.createdAt - b.createdAt));
  }, []);
  useEffect(() => {
    if (show) reload();
  }, [show, reload]);
  if (!show) return null;
  const close = () => useStore.getState().setUI({ showProjects: false });
  const visible = projects.filter((p) => filter === "all" || (filter === "unsorted" ? !p.collectionId : p.collectionId === filter));
  const targetCollection = filter === "all" || filter === "unsorted" ? null : filter;
  const open = (p: Project) => {
    const st = useStore.getState();
    st.setDesign(p.design, true);
    st.setProject(p.id);
    close();
  };
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal projects" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>My designs</h2>
          <button className="icon-btn" onClick={close}>✕</button>
        </header>
        <div className="projects-body">
          <aside className="collections">
            <button className={"coll" + (filter === "all" ? " active" : "")} onClick={() => setFilter("all")}>All designs <span>{projects.length}</span></button>
            <button className={"coll" + (filter === "unsorted" ? " active" : "")} onClick={() => setFilter("unsorted")}>Unsorted <span>{projects.filter((p) => !p.collectionId).length}</span></button>
            <div className="mini-label">Collections</div>
            {collections.map((c) =>
              renaming === c.id ? (
                <input key={c.id} className="coll-input" autoFocus defaultValue={c.name} onBlur={async (e) => {
                  await putCollection({ ...c, name: e.target.value || c.name });
                  setRenaming(null);
                  reload();
                }} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
              ) : (
                <div key={c.id} className={"coll" + (filter === c.id ? " active" : "")} onClick={() => setFilter(c.id)}>
                  📁 {c.name} <span>{projects.filter((p) => p.collectionId === c.id).length}</span>
                  <span className="coll-actions" onClick={(e) => e.stopPropagation()}>
                    <button className="icon-btn" title="Rename" onClick={() => setRenaming(c.id)}>✎</button>
                    <button className={"icon-btn danger" + (armed === c.id ? " armed" : "")} title="Delete collection (designs move to Unsorted)" onClick={async () => {
                      if (armed !== c.id) return arm(c.id);
                      await deleteCollection(c.id);
                      setFilter("all");
                      reload();
                    }}>{armed === c.id ? "Delete?" : "✕"}</button>
                  </span>
                </div>
              ),
            )}
            <button className="btn ghost" onClick={async () => {
              const c = { id: uid(), name: `Collection ${collections.length + 1}`, createdAt: Date.now() };
              await putCollection(c);
              setFilter(c.id);
              await reload();
              setRenaming(c.id);
            }}>＋ New collection</button>
            <div className="backup">
              <button className="btn small ghost" onClick={() => {
                const blob = new Blob([exportBackup(projects, collections)], { type: "application/json" });
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = "ring-studio-backup.json";
                a.click();
              }}>⬇ Backup</button>
              <label className="btn small ghost">
                ⬆ Restore
                <input type="file" accept="application/json" hidden onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  try {
                    const n = await importBackup(await f.text());
                    setNote(`Restored ${n} designs.`);
                    reload();
                  } catch (err) {
                    setNote(String(err));
                  }
                }} />
              </label>
            </div>
            {note && <p className="hint">{note}</p>}
          </aside>
          <main>
            <div className="toolbar-row">
              <button className="btn primary" onClick={async () => {
                await saveCurrent(false, projectId ? undefined : targetCollection);
                reload();
              }}>💾 {projectId ? "Save current" : "Save current design here"}</button>
              <button className="btn" onClick={async () => {
                await saveCurrent(true, targetCollection);
                reload();
              }}>Save as new copy</button>
            </div>
            <div className="mini-label">Start something new</div>
            <div className="chips">
              <button className="chip" onClick={() => {
                const st = useStore.getState();
                st.setDesign(blankDesign(), true);
                st.setFresh(true);
                st.setProject(null);
                close();
              }}>＋ Blank ring</button>
              {STARTERS.map((s) => (
                <button key={s.id} className="chip" onClick={() => {
                  const st = useStore.getState();
                  st.setDesign(s.make(), true);
                  st.setFresh(true);
                  st.setProject(null);
                  close();
                }}>{s.name}</button>
              ))}
            </div>
            <div className="project-grid">
              {!visible.length && <p className="empty">No saved designs here yet.</p>}
              {visible.map((p) => (
                <div key={p.id} className={"project-card" + (p.id === projectId ? " current" : "")}>
                  <button className="thumb" onClick={() => open(p)}>
                    {p.thumbnail ? <img src={p.thumbnail} alt={p.name} /> : <span>💍</span>}
                  </button>
                  <div className="project-meta">
                    <b>{p.name}</b>
                    <span>{new Date(p.updatedAt).toLocaleDateString()}</span>
                  </div>
                  <div className="project-actions">
                    <select value={p.collectionId ?? ""} onChange={async (e) => {
                      await putProject({ ...p, collectionId: e.target.value || null });
                      reload();
                    }}>
                      <option value="">Unsorted</option>
                      {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <button className="icon-btn" title="Duplicate" onClick={async () => {
                      await putProject({ ...p, id: uid(), name: p.name + " copy", createdAt: Date.now(), updatedAt: Date.now() });
                      reload();
                    }}>⧉</button>
                    <button className={"icon-btn danger" + (armed === p.id ? " armed" : "")} title={armed === p.id ? "Tap again to delete" : "Delete"} onClick={async () => {
                      if (armed !== p.id) return arm(p.id);
                      await deleteProject(p.id);
                      if (p.id === projectId) useStore.getState().setProject(null);
                      reload();
                    }}>{armed === p.id ? "Delete?" : "🗑"}</button>
                  </div>
                </div>
              ))}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
