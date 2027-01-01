/**
 * Everything Basket can say, and the rules for when he may say it.
 * Pure functions only: no React, no storage, no timers.
 *
 * Privacy: lines are built only from counts and the fixed nouns below. Item
 * titles, extracted text and unknown category names never reach a line.
 */
import type { BasketState } from "./basket-animations";

/* ---------- Types ---------- */

export type ItemKind = "photo" | "screenshot" | "file" | "link" | "note";
export type KindCounts = Partial<Record<ItemKind, number>>;

export type CategorySlug = keyof typeof CATEGORY_NOUNS;

/** Counts from real database queries. Leave out whatever you haven't queried. */
export interface DrawerStats {
  /** Items in the drawer that finished organizing. */
  total: number;
  /** Organized items per category. Slugs Basket doesn't know are ignored. */
  byCategory?: Partial<Record<CategorySlug, number>> & Record<string, number | undefined>;
}

export type LineKind = "ambient" | "upload" | "done" | "error";

export interface BasketAction {
  label: string;
  onSelect: () => void;
}

export interface BasketLine {
  kind: LineKind;
  message: string;
  /** Optional second, quieter sentence. */
  detail?: string;
  state: BasketState;
  action?: BasketAction;
  /** ms on screen. `null` keeps it until dismissed or replaced. */
  duration?: number | null;
}

/* ---------- Copy ---------- */

export const LINES = {
  welcome: [
    "Hey! I'm Basket. I'll help keep all your saved things nice and organized.",
    "Hey there! I'm Basket. Toss anything in here and I'll help you keep track of it!",
  ],
  returning: [
    "Hey! Good to see you again!",
    "Welcome back! Ready to put a few things away?",
    "Hey hey! Your basket is looking good.",
    "Hi! I've kept everything nice and tidy while you were away.",
  ],
  uploadOne: [
    "Got it! Let me put this away for you.",
    "On it! I'll figure out what this is.",
    "Just sorting this one out...",
  ],
  uploadScreenshot: ["One screenshot coming right up!"],
  uploadMany: [
    "Got it! Let me put these away for you.",
    "On it! I'll figure out what these are.",
    "Just sorting these out...",
  ],
  done: [
    "All organized!",
    "Found a home for this one!",
    "Done! Tucked safely into your basket.",
    "Another one safely tucked away!",
  ],
  empty: ["Hey! I'm Basket. Your basket is waiting for something to organize!"],
} as const satisfies Record<string, readonly string[]>;

const KIND_NOUNS: Record<ItemKind, [one: string, many: string]> = {
  photo: ["photo", "photos"],
  screenshot: ["screenshot", "screenshots"],
  file: ["file", "files"],
  link: ["link", "links"],
  note: ["note", "notes"],
};

/** Allowlist. Add a category here to let Basket mention it out loud. */
export const CATEGORY_NOUNS = {
  recipes: ["recipe", "recipes"],
  receipts: ["receipt", "receipts"],
  selfies: ["selfie", "selfies"],
  "group-photos": ["group photo", "group photos"],
  pets: ["pet photo", "pet photos"],
  food: ["food photo", "food photos"],
  travel: ["travel photo", "travel photos"],
  nature: ["nature photo", "nature photos"],
  celebrations: ["celebration photo", "celebration photos"],
  events: ["ticket", "tickets"],
  gifts: ["gift idea", "gift ideas"],
} as const satisfies Record<string, readonly [string, string]>;

/* ---------- Helpers ---------- */

/** Only whole, positive numbers are ever spoken. */
export function isCount(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0;
}

/** Picks a line at random, avoiding the one said last. */
export function pickLine(
  pool: readonly string[],
  last?: string | null,
  random: () => number = Math.random,
): string {
  const fresh = pool.filter((line) => line !== last);
  const from = fresh.length > 0 ? fresh : pool;
  return from[Math.floor(random() * from.length)]!;
}

export function sumCounts(counts: KindCounts): number {
  return Object.values(counts).reduce((sum, n) => sum + (isCount(n) ? n : 0), 0);
}

/** `{photo: 12, file: 3}` becomes "12 photos and 3 files". */
export function describeCounts(counts: KindCounts): string {
  const parts = (Object.keys(KIND_NOUNS) as ItemKind[]).flatMap((kind) => {
    const n = counts[kind];
    return isCount(n) ? [`${n} ${KIND_NOUNS[kind][n === 1 ? 0 : 1]}`] : [];
  });
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/* ---------- Where things went ---------- */

/** One Bin and how many things just went into it. Labels come from the app's fixed list. */
export interface SortedInto {
  label: string;
  one: string;
  many: string;
  count: number;
}

const article = (noun: string) => (/^[aeiou]/i.test(noun) ? `an ${noun}` : `a ${noun}`);

/** One line for the whole batch, never one per file. */
export function sortedLine(bins: readonly SortedInto[], last?: string | null, random?: () => number): { message: string; detail?: string } {
  const only = bins[0];
  if (bins.length === 1 && only) {
    if (only.count > 1) return { message: `I put ${only.count} ${only.many} into ${only.label}!` };
    return {
      message: pickLine(
        [
          `I just tucked that into ${only.label}!`,
          `Found ${article(only.one)}! It's in ${only.label} now.`,
          `Your ${only.one} is safely in ${only.label}.`,
        ],
        last,
        random,
      ),
    };
  }
  const top = [...bins].sort((a, b) => b.count - a.count);
  const named = top.slice(0, 3).map((b) => `${b.count} in ${b.label}`).join(", ");
  return {
    message: pickLine(["Your new things are all sorted!", "I've put everything where it belongs!"], last, random),
    detail: `${named}${top.length > 3 ? " and more" : ""}.`,
  };
}

/* ---------- Trouble ---------- */

export type FailureReason = "unsure" | "limit" | "busy";

export function failureLine(reason: FailureReason, count: number, canRetry: boolean): string {
  const many = count > 1;
  const saved = many ? "They're safe in your basket" : "It's safe in your basket";
  switch (reason) {
    case "limit":
      return `${saved}. This month's sorting is used up, so I'll get to ${many ? "them" : "it"} next month.`;
    case "busy":
      return `${saved}. I need a little breather, then I'll sort ${many ? "them" : "it"}.`;
    case "unsure":
      return `Oops! I couldn't quite figure ${many ? `${count} of these` : "this one"} out.${canRetry ? " Want me to try again?" : ""}`;
  }
}

/* ---------- Statistics ---------- */

export interface StatLine {
  /** Includes the number, so the line becomes fresh again once it changes. */
  key: string;
  text: string;
}

export function statLines(stats: DrawerStats): StatLine[] {
  const lines: StatLine[] = [];
  if (isCount(stats.total) && stats.total >= 5) {
    lines.push({
      key: `total:${stats.total}`,
      text: `Your basket has ${stats.total} items now!`,
    });
  }
  for (const slug of Object.keys(CATEGORY_NOUNS) as CategorySlug[]) {
    const n = stats.byCategory?.[slug];
    if (!isCount(n) || n < 2) continue;
    lines.push(
      slug === "receipts"
        ? { key: "receipts", text: "Your receipts are all tucked away in one place." }
        : { key: `${slug}:${n}`, text: `I found ${n} ${CATEGORY_NOUNS[slug][1]} in your basket!` },
    );
  }
  return lines;
}

/** A statistic the user hasn't been told yet, or null. */
export function pickStat(
  stats: DrawerStats | undefined,
  seen: readonly string[],
  random: () => number = Math.random,
): StatLine | null {
  if (!stats) return null;
  const fresh = statLines(stats).filter((line) => !seen.includes(line.key));
  return fresh[Math.floor(random() * fresh.length)] ?? null;
}

/* ---------- Milestones ---------- */

const FIRST_MILESTONES = [10, 25, 50, 100, 250, 500];

/** Highest milestone passed going from `before` to `after`, or null. */
export function crossedMilestone(before: number, after: number): number | null {
  if (!isCount(after) || after <= before) return null;
  const top =
    after >= 1000
      ? Math.floor(after / 1000) * 1000
      : FIRST_MILESTONES.findLast((m) => m <= after);
  return top !== undefined && top > before ? top : null;
}

/** Speaks the real total, which may be a little past the milestone. */
export function milestoneLine(total: number, random: () => number = Math.random): string {
  return pickLine(
    [
      `Look at us go! ${total} things organized!`,
      `Wow, we've organized ${total} things together!`,
      `${total} things in! Your basket is getting beautifully organized!`,
    ],
    null,
    random,
  );
}

/* ---------- Who may speak over whom ---------- */

/**
 * - ambient (greetings, statistics) only ever fills silence
 * - done never covers an error the user hasn't dealt with
 * - upload and error answer something that just happened, so they always show
 */
export function canReplace(current: LineKind | null, next: LineKind): boolean {
  if (current === null) return true;
  if (next === "ambient") return false;
  if (next === "done") return current !== "error";
  return true;
}
