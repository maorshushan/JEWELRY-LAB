import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GUIDE_INDEX } from "../data/guide";
import { useStore } from "../store";

/** Open the guide, at an entry or at the start. */
export function openGuide(id = "") {
  useStore.getState().setUI({ guide: id });
}

const hoverable = typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

/**
 * A small (i) next to a jewellery term: hover (or tap) for a short explanation, with a link to the
 * full entry in the guide. It's a span, not a button, so a <label> around it doesn't treat it as
 * the control it labels.
 */
export function Info({ id }: { id: string }) {
  const hit = GUIDE_INDEX[id];
  const ref = useRef<HTMLSpanElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const timer = useRef(0);
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const hideSoon = () => { clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(false), 180); };

  useLayoutEffect(() => {
    if (!open || !ref.current) {
      setPos(null);
      return;
    }
    const r = ref.current.getBoundingClientRect();
    const w = Math.min(280, window.innerWidth - 16);
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const h = tipRef.current?.offsetHeight ?? 120;
    const above = r.bottom + 8 + h > window.innerHeight - 8 && r.top - 8 - h > 8;
    setPos({ left, top: above ? r.top - 8 - h : r.bottom + 8, above });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || tipRef.current?.contains(t)) return;
      setOpen(false);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("scroll", away, true);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("scroll", away, true);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (!hit) return null;
  const toggle = (e: React.SyntheticEvent) => {
    // don't let a surrounding label or section header act on it
    e.preventDefault();
    e.stopPropagation();
    // with a mouse, hovering has already opened it: a click keeps it open
    clearTimeout(timer.current);
    setOpen((o) => (hoverable ? true : !o));
  };
  return (
    <>
      <span
        ref={ref}
        className={"info-dot" + (open ? " open" : "")}
        role="button"
        tabIndex={0}
        aria-label={`What is ${hit.entry.term}?`}
        aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && toggle(e)}
        onPointerEnter={hoverable ? show : undefined}
        onPointerLeave={hoverable ? hideSoon : undefined}
      >
        i
      </span>
      {open && createPortal(
        <div
          ref={tipRef}
          className="info-tip"
          role="tooltip"
          style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, visibility: pos ? "visible" : "hidden" }}
          onPointerEnter={hoverable ? show : undefined}
          onPointerLeave={hoverable ? hideSoon : undefined}
          onClick={(e) => e.stopPropagation()}
        >
          <b>{hit.entry.term}</b>
          <p>{hit.entry.short}</p>
          <button type="button" className="link" onClick={() => { setOpen(false); openGuide(id); }}>Read more in the guide →</button>
        </div>,
        document.body,
      )}
    </>
  );
}
