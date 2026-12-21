import { useStore } from "./store";
import { getProject, type Project } from "./storage/projects";
import { saveCurrent } from "./ui/ProjectsModal";
import type { Design } from "./types";

// Two screens: the home page (pieces) and the editor. The URL mirrors the screen so the
// browser's back button works: "./" is home, "?piece=<id>" a saved piece, "?edit" an unsaved one.

function setUrl(search: string, replace = false) {
  const url = location.pathname + search;
  if (replace) history.replaceState({ v: 1 }, "", url);
  else history.pushState({ v: 1 }, "", url);
}

export function openPiece(p: Project, fresh = false) {
  const st = useStore.getState();
  st.setDesign(p.design, true);
  st.setFresh(fresh);
  st.setProject(p.id);
  st.select(null);
  st.setView("editor");
  setUrl("?piece=" + encodeURIComponent(p.id));
}

export function openDesign(d: Design, projectId: string | null) {
  const st = useStore.getState();
  st.setDesign(d, true);
  st.setProject(projectId);
  st.select(null);
  st.setView("editor");
  setUrl(projectId ? "?piece=" + encodeURIComponent(projectId) : "?edit");
}

/** Leave the editor. Unsaved work is saved to the piece first, so nothing is lost. */
export async function goHome(fromPopState = false) {
  const st = useStore.getState();
  if (st.view === "editor" && (st.dirty || !st.projectId)) {
    try {
      await saveCurrent();
    } catch {
      /* storage full or blocked: the autosaved working copy in localStorage remains */
    }
  }
  useStore.getState().setUI({ showProjects: false, placing: false });
  useStore.getState().setView("home");
  if (!fromPopState) setUrl("", false);
}

/** On load, open the piece named in the URL; keep the history in step with the view. */
export async function initNav() {
  const q = new URLSearchParams(location.search);
  const id = q.get("piece");
  if (id) {
    const p = await getProject(id);
    if (p) {
      const st = useStore.getState();
      if (st.projectId !== p.id) {
        st.setDesign(p.design, true);
        st.setProject(p.id);
      }
    } else {
      useStore.getState().setView("home");
      setUrl("", true);
    }
  }
  window.addEventListener("popstate", async () => {
    const qs = new URLSearchParams(location.search);
    const pid = qs.get("piece");
    if (pid) {
      const p = await getProject(pid);
      if (p) {
        const st = useStore.getState();
        st.setDesign(p.design, true);
        st.setProject(p.id);
        st.setView("editor");
        return;
      }
    }
    if (qs.has("edit")) {
      useStore.getState().setView("editor");
      return;
    }
    await goHome(true);
  });
}
