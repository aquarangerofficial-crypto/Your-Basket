import { useCallback, useEffect, useRef, useState } from "react";
import type { Drawer } from "./use-drawer";
import { allowed, ask, folders as saved, scan, type Folder, type Found } from "./watch";

const EVERY_MS = 30_000;
/** Taken in small helpings, so a big folder doesn't flood the queue. */
const HELPING = 10;
export const canWatch = () => "showDirectoryPicker" in window && "indexedDB" in window;

export function useWatch(drawer: Drawer, userId: string) {
  const [folders, setFolders] = useState<(Folder & { done: string[] })[]>([]);
  /** Why it's resting, in words for the user. */
  const [paused, setPaused] = useState<string | null>(null);
  const running = useRef(false);
  const latest = useRef(drawer);
  useEffect(() => { latest.current = drawer; }, [drawer]);

  const reload = useCallback(async () => { if (canWatch()) setFolders(await saved.load(userId).catch(() => [])); }, [userId]);
  useEffect(() => { void reload(); }, [reload]);

  const pickUp = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      for (const folder of await saved.load(userId)) {
        if (!(await allowed(folder))) { setPaused("I need your OK to look in your folders again."); return; }
        const done = new Set(folder.done);
        const found = (await scan(folder.handle, done)).slice(0, HELPING);
        if (found.length === 0) continue;
        const files = new Map<File, Found>();
        for (const f of found) { const file = await f.handle.getFile().catch(() => null); if (file) files.set(file, f); }
        const { full, failed } = await latest.current.addFiles([...files.keys()], { byItself: true });
        for (const [file, f] of files) if (!failed.includes(file)) done.add(f.key);
        await saved.save({ ...folder, done: [...done] });
        if (full) setPaused("Your basket is full, so I've stopped picking up files.");
        return; // the next helping waits until these are sorted
      }
    } catch {
      setPaused("I couldn't look in one of your folders. It may have been moved.");
    } finally {
      running.current = false;
    }
  }, [userId]);

  const limited = drawer.items.some((i) => i.status === "failed" && i.failure === "limit");
  const active = folders.length > 0 && paused === null && !limited;
  const idle = drawer.connection === "ready" && !drawer.progress && drawer.saving === 0;
  useEffect(() => {
    if (!active || !idle) return;
    void pickUp();
    const timer = setInterval(() => void pickUp(), EVERY_MS);
    return () => clearInterval(timer);
  }, [active, idle, pickUp]);

  return {
    folders,
    paused: paused ?? (limited && folders.length > 0 ? "This month's sorting is used up, so I'm resting until next month." : null),
    /** Call from a click. Opens the browser's own folder picker. */
    async choose(): Promise<{ handle: FileSystemDirectoryHandle; found: Found[] } | null> {
      const handle = await window.showDirectoryPicker!({ mode: "read" }).catch(() => null); // closed without choosing
      return handle && { handle, found: await scan(handle, new Set()) };
    },
    async add(handle: FileSystemDirectoryHandle, skip: Found[]) {
      await saved.save({ id: crypto.randomUUID(), name: handle.name, userId, handle, done: skip.map((f) => f.key) });
      setPaused(null);
      await reload();
    },
    async remove(id: string) { await saved.remove(id); await reload(); },
    /** Call from a click. */
    async resume() { for (const f of folders) await ask(f); setPaused(null); },
  };
}
export type Watch = ReturnType<typeof useWatch>;
