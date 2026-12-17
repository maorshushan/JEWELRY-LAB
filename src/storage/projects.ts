import type { Design } from "../types";

// Local project storage in IndexedDB: projects grouped into collections.

export interface Collection {
  id: string;
  name: string;
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  collectionId: string | null;
  design: Design;
  thumbnail: string | null;
  createdAt: number;
  updatedAt: number;
}

const DB = "ring-studio";
let dbPromise: Promise<IDBDatabase> | null = null;

function db() {
  if (!dbPromise)
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains("projects")) d.createObjectStore("projects", { keyPath: "id" });
        if (!d.objectStoreNames.contains("collections")) d.createObjectStore("collections", { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return dbPromise;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const listProjects = () => tx<Project[]>("projects", "readonly", (s) => s.getAll() as IDBRequest<Project[]>);
export const getProject = (id: string) => tx<Project | undefined>("projects", "readonly", (s) => s.get(id) as IDBRequest<Project | undefined>);
export const putProject = (p: Project) => tx("projects", "readwrite", (s) => s.put(p));
export const deleteProject = (id: string) => tx("projects", "readwrite", (s) => s.delete(id));

export const listCollections = () => tx<Collection[]>("collections", "readonly", (s) => s.getAll() as IDBRequest<Collection[]>);
export const putCollection = (c: Collection) => tx("collections", "readwrite", (s) => s.put(c));
export async function deleteCollection(id: string) {
  // projects in it move to "Unsorted"
  for (const p of await listProjects()) if (p.collectionId === id) await putProject({ ...p, collectionId: null });
  await tx("collections", "readwrite", (s) => s.delete(id));
}

export function exportBackup(projects: Project[], collections: Collection[]) {
  return JSON.stringify({ app: "ring-studio", version: 1, projects, collections });
}

export async function importBackup(text: string) {
  const data = JSON.parse(text);
  if (data.app !== "ring-studio") throw new Error("Not a Jewelry Lab backup");
  for (const c of data.collections ?? []) await putCollection(c);
  for (const p of data.projects ?? []) await putProject(p);
  return (data.projects ?? []).length as number;
}
