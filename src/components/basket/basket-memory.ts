/**
 * What Basket remembers, all of it non-sensitive:
 *   localStorage    met   - has this browser met Basket?
 *                   stats - keys of statistics already told, e.g. "total:28"
 *   sessionStorage  greeted, milestones
 * No dialogue text is stored. If storage is blocked, memory lasts until reload.
 */
const PREFIX = "basket:";
const MAX_REMEMBERED = 20;
const fallback = new Map<string, string>();

type Area = "local" | "session";

function read(area: Area, key: string): string | null {
  try {
    const store = area === "local" ? window.localStorage : window.sessionStorage;
    return store.getItem(PREFIX + key) ?? fallback.get(key) ?? null;
  } catch {
    return fallback.get(key) ?? null;
  }
}

function write(area: Area, key: string, value: string): void {
  try {
    const store = area === "local" ? window.localStorage : window.sessionStorage;
    store.setItem(PREFIX + key, value);
  } catch {
    fallback.set(key, value);
  }
}

function readList(area: Area, key: string): string[] {
  try {
    const value: unknown = JSON.parse(read(area, key) ?? "[]");
    return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function addTo(area: Area, key: string, item: string): void {
  const list = readList(area, key).filter((v) => v !== item);
  write(area, key, JSON.stringify([...list, item].slice(-MAX_REMEMBERED)));
}

export const memory = {
  hasMet: () => read("local", "met") === "1",
  setMet: () => write("local", "met", "1"),
  wasGreeted: () => read("session", "greeted") === "1",
  setGreeted: () => write("session", "greeted", "1"),
  toldStats: () => readList("local", "stats"),
  addStat: (key: string) => addTo("local", "stats", key),
  milestones: () => readList("session", "milestones"),
  addMilestone: (n: number) => addTo("session", "milestones", String(n)),
};
