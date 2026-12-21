import { useEffect, useMemo, useRef, useState } from "react";
import { GUIDE, GUIDE_INDEX } from "../data/guide";
import { useStore } from "../store";
import { UI } from "./icons";

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

/** The jewellery guide: how a piece is made and what every part is called. */
export function Guide() {
  const target = useStore((s) => s.ui.guide);
  const [query, setQuery] = useState("");
  const [flash, setFlash] = useState<string | null>(null);
  const [active, setActive] = useState(GUIDE[0].id);
  const bodyRef = useRef<HTMLDivElement>(null);
  const close = () => useStore.getState().setUI({ guide: null });

  const q = norm(query.trim());
  const chapters = useMemo(() => {
    if (!q) return GUIDE;
    return GUIDE.map((c) => ({
      ...c,
      entries: c.entries.filter((e) => norm([e.term, e.short, ...e.body].join(" ")).includes(q)),
    })).filter((c) => c.entries.length);
  }, [q]);

  const goTo = (id: string) => {
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-guide="${id}"]`);
    if (!el || !bodyRef.current) return;
    // on phones the chapter chips stay at the top: land below them
    const chips = bodyRef.current.querySelector<HTMLElement>(".guide-chips");
    const pad = chips && getComputedStyle(chips).display !== "none" ? chips.offsetHeight + 6 : 12;
    bodyRef.current.scrollTo({ top: el.offsetTop - pad, behavior: "smooth" });
    if (GUIDE_INDEX[id]) {
      setFlash(id);
      window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
    }
  };

  // open at the asked entry
  useEffect(() => {
    if (target === null) return;
    setQuery("");
    if (target) requestAnimationFrame(() => requestAnimationFrame(() => goTo(target)));
    else bodyRef.current?.scrollTo({ top: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  useEffect(() => {
    if (target === null) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [target]);

  // the chapter in view, for the contents list
  const onScroll = () => {
    const b = bodyRef.current;
    if (!b) return;
    let cur = chapters[0]?.id ?? "";
    for (const c of chapters) {
      const el = b.querySelector<HTMLElement>(`[data-guide="${c.id}"]`);
      if (el && el.offsetTop - 40 <= b.scrollTop) cur = c.id;
    }
    setActive(cur);
  };

  if (target === null) return null;
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal guide" role="dialog" aria-label="Jewellery guide" onClick={(e) => e.stopPropagation()}>
        <header>
          <span className="guide-icon">{UI.book()}</span>
          <h2>Jewellery guide</h2>
          <label className="guide-search">
            {UI.search()}
            <input type="search" placeholder="Search: prong, karat, culet…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the guide" />
          </label>
          <button className="icon-btn" onClick={close} aria-label="Close">{UI.close()}</button>
        </header>
        <div className="guide-main">
          <nav className="guide-toc" aria-label="Contents">
            {chapters.map((c) => (
              <div key={c.id} className={"guide-toc__chapter" + (active === c.id ? " active" : "")}>
                <button type="button" onClick={() => goTo(c.id)}>{c.title}</button>
                <ul>
                  {c.entries.map((e) => (
                    <li key={e.id}><button type="button" onClick={() => goTo(e.id)}>{e.term}</button></li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="guide-body" ref={bodyRef} onScroll={onScroll}>
            <div className="guide-chips" aria-label="Chapters">
              {chapters.map((c) => (
                <button key={c.id} type="button" className={"chip" + (active === c.id ? " active" : "")} onClick={() => goTo(c.id)}>{c.title}</button>
              ))}
            </div>
            {!q && (
              <p className="guide-lead">
                New to jewellery? This guide explains how a piece goes from a 3D design to something you can wear, and what each part
                is called. Tap the <span className="info-dot static">i</span> next to a term in the app for a short explanation.
              </p>
            )}
            {chapters.length === 0 && <p className="guide-empty">Nothing matches “{query}”.</p>}
            {chapters.map((c) => (
              <section key={c.id} data-guide={c.id} className="guide-chapter">
                <h3>{c.title}</h3>
                {!q && <p className="guide-intro">{c.intro}</p>}
                {c.entries.map((e) => (
                  <article key={e.id} data-guide={e.id} className={"guide-entry" + (flash === e.id ? " flash" : "")}>
                    <h4>{e.term}</h4>
                    <p className="guide-short">{e.short}</p>
                    {e.body.map((para, k) => <p key={k}>{para}</p>)}
                    {e.see && e.see.length > 0 && (
                      <div className="guide-see">
                        <span>See also</span>
                        {e.see.filter((id) => GUIDE_INDEX[id]).map((id) => (
                          <button key={id} type="button" className="chip" onClick={() => { setQuery(""); requestAnimationFrame(() => goTo(id)); }}>
                            {GUIDE_INDEX[id].entry.term}
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </section>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
