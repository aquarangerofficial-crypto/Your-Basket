import type { SortedInto } from "../components/basket";
import { BINS, isBin, type Bin } from "./bins";
import type { Item } from "./item";

/** One finished batch. Kept so the user can see where things went. */
export interface Activity {
  id: string;
  at: number;
  seen: boolean;
  groups: { bin: Bin; itemIds: string[] }[];
}

/** Older ones are cleared away. */
export const KEEP = 40;

export function readActivity(id: string, d: Record<string, unknown>): Activity {
  const groups = Array.isArray(d.groups) ? (d.groups as Partial<Activity["groups"][number]>[]) : [];
  return {
    id,
    at: typeof d.at === "number" ? d.at : 0,
    seen: d.seen === true,
    groups: groups.flatMap((g) => (isBin(g?.bin) && Array.isArray(g.itemIds) ? [{ bin: g.bin, itemIds: g.itemIds.filter((x) => typeof x === "string") }] : [])),
  };
}

export function groupByBin(items: readonly Item[]): Activity["groups"] {
  const groups = new Map<Bin, string[]>();
  for (const i of items) groups.set(i.category, [...(groups.get(i.category) ?? []), i.id]);
  return [...groups].map(([bin, itemIds]) => ({ bin, itemIds })).sort((a, b) => b.itemIds.length - a.itemIds.length);
}

export const intoBins = (groups: Activity["groups"]): SortedInto[] =>
  groups.map((g) => ({ label: BINS[g.bin].label, one: BINS[g.bin].one, many: BINS[g.bin].many, count: g.itemIds.length }));

/** "Your selfie was sorted into Selfies." */
export function groupText(g: Activity["groups"][number]): string {
  const { label, one, many } = BINS[g.bin];
  const n = g.itemIds.length;
  return n === 1 ? `Your ${one} was sorted into ${label}.` : `${n} ${many} were sorted into ${label}.`;
}

export function summary(groups: Activity["groups"]): string {
  if (groups.length === 1) return groupText(groups[0]!);
  const n = groups.reduce((sum, g) => sum + g.itemIds.length, 0);
  return `${n} new things were sorted into ${groups.length} Bins.`;
}

export function timeAgo(at: number, now = Date.now()): string {
  const minutes = Math.round((now - at) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} hr ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
