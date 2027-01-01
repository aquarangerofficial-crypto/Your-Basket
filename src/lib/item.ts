import type { DrawerStats, ItemKind } from "../components/basket";
import { BINS, PHOTO_TYPES, isLastResort, isPhotoType, readBin, toBin, type Bin, type PhotoType } from "./bins";

export type { ItemKind };
export type Status = "processing" | "organized" | "failed";

export interface Detail { label: string; value: string }

/** One document in the database. */
export interface Item {
  id: string;
  kind: ItemKind;
  status: Status;
  title: string;
  /** The one Bin it lives in. */
  category: Bin;
  /** The runner-up, offered when sorting wasn't sure. */
  secondBin: Bin | null;
  photoType: PhotoType | null;
  /** 0 to 1, or null if it hasn't been sorted by Claude. */
  confidence: number | null;
  /** Why it was put there, in plain words. */
  reason: string;
  /** The user chose or confirmed the Bin. Sorting never changes it after that. */
  userSorted: boolean;
  sortedAt: number | null;
  /** How often sorting was started, and what stopped it last time. */
  attempts: number;
  failure: string | null;
  /** SHA-256 of the file, so the same one isn't added twice. */
  hash: string | null;
  summary: string;
  tags: string[];
  details: Detail[];
  /** Text read out of the item, for search. */
  text: string;
  /** YYYY-MM-DD */
  eventDate: string | null;
  isPrivate: boolean;
  /** The user's own words: a note's body, or a comment on a file or link. */
  note: string;
  url: string | null;
  assetId: string | null;
  thumbId: string | null;
  contentType: string | null;
  fileName: string | null;
  createdAt: number;
  /** Fields the user set by hand. Sorting again leaves them alone. */
  locked: string[];
}

const KINDS: readonly string[] = ["photo", "screenshot", "file", "link", "note"];
const str = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function parseDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) ? v : null;
}

function parseDetails(v: unknown): Detail[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((d: Partial<Detail> | null) => ({ label: str(d?.label, 40), value: str(String(d?.value ?? ""), 300) }))
    .filter((d) => d.label && d.value)
    .slice(0, 8);
}

/** Stored data is never trusted to have the right shape. */
export function readItem(id: string, d: Record<string, unknown>): Item {
  return {
    id,
    kind: KINDS.includes(d.kind as string) ? (d.kind as ItemKind) : "note",
    status: d.status === "organized" || d.status === "failed" ? d.status : "processing",
    title: str(d.title, 200) || "Untitled",
    category: readBin(d.category, String(d.kind)),
    secondBin: toBin(d.secondBin),
    photoType: isPhotoType(d.photoType) ? d.photoType : null,
    confidence: typeof d.confidence === "number" ? d.confidence : null,
    reason: str(d.reason, 300),
    // Before Bins, a hand-picked category was only recorded as a locked field
    userSorted: d.userSorted === true || strings(d.locked).includes("category"),
    sortedAt: typeof d.sortedAt === "number" ? d.sortedAt : null,
    attempts: typeof d.attempts === "number" ? d.attempts : 0,
    failure: strOrNull(d.failure),
    hash: strOrNull(d.hash),
    summary: str(d.summary, 600),
    tags: strings(d.tags),
    details: parseDetails(d.details),
    text: str(d.text, 8000),
    eventDate: parseDate(d.eventDate),
    isPrivate: d.isPrivate === true,
    note: typeof d.note === "string" ? d.note : "",
    url: strOrNull(d.url),
    assetId: strOrNull(d.assetId),
    thumbId: strOrNull(d.thumbId),
    contentType: strOrNull(d.contentType),
    fileName: strOrNull(d.fileName),
    createdAt: typeof d.createdAt === "number" ? d.createdAt : 0,
    locked: strings(d.locked),
  };
}

export function newItem(id: string, fields: Partial<Item> & Pick<Item, "kind" | "title">): Item {
  return { ...readItem(id, {}), createdAt: Date.now(), ...fields, id };
}

export const SURE = 0.8;
export const UNSURE = 0.5;
/** Sorted, but worth a "did I get that right?" */
export const isGuess = (i: Item) => i.status === "organized" && !i.userSorted && i.confidence !== null && i.confidence < SURE;

/** Relationships are easy to overclaim. When unsure, fall back to what can be seen. */
const BROADER: Partial<Record<Bin, Bin>> = { friends: "group-photos", "family-photos": "group-photos" };

/** What Claude saw, cleaned up into a patch that respects the user's own edits. */
export function toPatch(reply: unknown, item: Item): Partial<Item> {
  if (typeof reply !== "object" || reply === null || Array.isArray(reply)) throw { code: "invalid_json" };
  const r = reply as Record<string, unknown>;
  const isPicture = item.kind === "photo" || item.kind === "screenshot";
  const photoType = isPicture && isPhotoType(r.photoType) ? r.photoType : null;
  const second = toBin(r.secondBin);
  const given = Number(r.confidence);
  const confidence = Number.isFinite(given) && r.confidence !== null ? Math.min(1, Math.max(0, given > 1 ? given / 100 : given)) : UNSURE;

  let bin = toBin(r.bin) ?? (photoType && PHOTO_TYPES[photoType]) ?? second ?? (isPicture ? "other-photos" : "everything-else");
  // "Other" alongside a recognizable subject contradicts itself: believe the subject
  if (isLastResort(bin)) {
    const better = photoType && PHOTO_TYPES[photoType];
    if (better && !isLastResort(better)) bin = better;
  }
  if (confidence < UNSURE) bin = BROADER[bin] ?? bin;

  const patch: Partial<Item> = {
    status: "organized",
    failure: null,
    sortedAt: Date.now(),
    title: str(r.title, 80) || item.title,
    category: bin,
    secondBin: second !== bin ? second : null,
    photoType,
    confidence,
    reason: str(r.reason, 300),
    summary: str(r.summary, 400),
    tags: strings(r.tags).map((t) => t.trim().toLowerCase().slice(0, 30)).filter(Boolean).slice(0, 8),
    details: parseDetails(r.details),
    text: str(r.text, 4000),
    eventDate: parseDate(r.eventDate),
    isPrivate: r.private === true,
  };
  if (isPicture) patch.kind = r.medium === "screenshot" ? "screenshot" : "photo";
  return keepEdits(patch, item);
}

export function keepEdits(patch: Partial<Item>, item: Item): Partial<Item> {
  const kept = { ...patch };
  for (const field of item.locked) delete kept[field as keyof Item];
  if (item.userSorted) delete kept.category;
  return kept;
}

/** Counts only what is in the database and finished. */
export function statsOf(items: readonly Item[]): DrawerStats {
  const done = items.filter((i) => i.status === "organized");
  const byCategory: Record<string, number> = {};
  for (const i of done) byCategory[i.category] = (byCategory[i.category] ?? 0) + 1;
  return { total: done.length, byCategory };
}

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Every word must appear somewhere in the item. */
export function matches(item: Item, query: string): boolean {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = plain(
    [item.title, item.summary, item.note, item.text, item.url, item.fileName, item.kind, BINS[item.category].label, item.photoType,
      ...item.tags, ...item.details.flatMap((d) => [d.label, d.value])].join(" "),
  );
  return words.every((w) => hay.includes(w));
}

export function localDay(d = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Things dated from today to 30 days out, soonest first. */
export function comingUp(items: readonly Item[], now = new Date()): Item[] {
  const from = localDay(now);
  const to = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30));
  return items
    .filter((i) => i.eventDate && i.eventDate >= from && i.eventDate <= to)
    .sort((a, b) => a.eventDate!.localeCompare(b.eventDate!));
}

export function dayLabel(day: string, now = new Date()): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const date = new Date(y, m - 1, d);
  const days = Math.round((date.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return date.toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric", ...(y !== now.getFullYear() && { year: "numeric" }),
  });
}

/** "https://x.com/a look at this" is a link with a comment. Anything else is a note. */
export function fromText(raw: string): Pick<Item, "kind" | "title" | "url" | "note"> {
  const text = raw.trim();
  const found = /^(https?:\/\/\S+)\s*([\s\S]*)$/i.exec(text) ?? /^([\s\S]{0,280}?)\s*(https?:\/\/\S+)$/i.exec(text);
  if (found) {
    const [url, rest] = /^https?:/i.test(found[1]!) ? [found[1]!, found[2]!] : [found[2]!, found[1]!];
    try {
      return { kind: "link", url: new URL(url).href, title: new URL(url).hostname.replace(/^www\./, ""), note: rest.trim() };
    } catch { /* not a real address: keep it as a note */ }
  }
  return { kind: "note", url: null, title: text.split("\n")[0]!.slice(0, 60) || "Note", note: text };
}
