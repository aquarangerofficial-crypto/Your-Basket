/**
 * Picks up files from folders the person chose, while the site is open. Uses the
 * browser's folder access (Chrome and Edge on a computer). Reads only.
 */
import { MAX_BYTES, canKeep } from "./files";

export interface Folder { id: string; name: string; userId: string; handle: FileSystemDirectoryHandle }
export interface Found { key: string; handle: FileSystemFileHandle }
type Permitted = { queryPermission?(o: { mode: "read" }): Promise<PermissionState>; requestPermission?(o: { mode: "read" }): Promise<PermissionState> };

declare global {
  interface Window { showDirectoryPicker?(o?: { mode?: "read" }): Promise<FileSystemDirectoryHandle> }
}

const DEPTH = 4;
/** Left alone this long, a file has finished downloading or saving. */
const SETTLED_MS = 5_000;
const SKIP = /^\.|^(node_modules|__MACOSX)$|\.(app|photoslibrary|bundle)$/i;

/** Everything in the folder we can keep and haven't handled. */
export async function scan(folder: FileSystemDirectoryHandle, done: ReadonlySet<string>, now = Date.now()): Promise<Found[]> {
  const found: Found[] = [];
  const visit = async (dir: FileSystemDirectoryHandle, path: string, depth: number) => {
    for await (const [name, handle] of dir.entries()) {
      if (SKIP.test(name)) continue;
      if (handle.kind === "directory") { if (depth < DEPTH) await visit(handle as FileSystemDirectoryHandle, `${path}${name}/`, depth + 1); continue; }
      if (!canKeep(name)) continue;
      const file = await (handle as FileSystemFileHandle).getFile().catch(() => null);
      if (!file || file.size === 0 || file.size > MAX_BYTES || now - file.lastModified < SETTLED_MS) continue;
      const key = `${path}${name}|${file.size}|${file.lastModified}`;
      if (!done.has(key)) found.push({ key, handle: handle as FileSystemFileHandle });
    }
  };
  await visit(folder, "", 0);
  return found;
}

export const allowed = async (f: Folder) => ((await (f.handle as Permitted).queryPermission?.({ mode: "read" })) ?? "granted") === "granted";
/** Call from a click. */
export const ask = async (f: Folder) => ((await (f.handle as Permitted).requestPermission?.({ mode: "read" })) ?? "granted") === "granted";

/* ---------- Remembered in this browser: folders, and what was already handled in each ---------- */

function store<T>(mode: IDBTransactionMode, job: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const opening = indexedDB.open("your-basket", 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore("folders", { keyPath: "id" });
    opening.onerror = () => no(opening.error);
    opening.onsuccess = () => {
      const request = job(opening.result.transaction("folders", mode).objectStore("folders"));
      request.onsuccess = () => { ok(request.result); opening.result.close(); };
      request.onerror = () => no(request.error);
    };
  });
}
type Saved = Folder & { done: string[] };
export const folders = {
  /** Only this account's: another person may sign in on the same computer. */
  load: async (userId: string) => (await store<Saved[]>("readonly", (s) => s.getAll())).filter((f) => f.userId === userId),
  save: (f: Saved) => store("readwrite", (s) => s.put(f)),
  remove: (id: string) => store("readwrite", (s) => s.delete(id)),
};
