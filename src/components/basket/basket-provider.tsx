"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { EXIT_MS, MIN_VISIBLE_MS, readingTime, type BasketState } from "./basket-animations";
import {
  LINES,
  canReplace,
  crossedMilestone,
  describeCounts,
  failureLine,
  isCount,
  milestoneLine,
  pickLine,
  pickStat,
  sortedLine,
  sumCounts,
  type BasketLine,
  type DrawerStats,
  type FailureReason,
  type KindCounts,
  type SortedInto,
} from "./basket-dialogue";
import { memory } from "./basket-memory";
import styles from "./basket.module.css";

/* ---------- One line at a time ---------- */

interface Spoken extends BasketLine {
  id: number;
  shownAt: number;
}

interface Dialogue {
  current: Spoken | null;
  /** Waits for `current` to reach its minimum time on screen. */
  pending: BasketLine | null;
  closing: boolean;
  nextId: number;
}

type DialogueEvent =
  | { type: "say"; line: BasketLine; now: number }
  | { type: "promote"; now: number }
  | { type: "close" }
  | { type: "clear"; now: number };

const SILENT: Dialogue = { current: null, pending: null, closing: false, nextId: 1 };

function show(s: Dialogue, line: BasketLine | null, now: number): Dialogue {
  return {
    current: line && { ...line, id: s.nextId, shownAt: now },
    pending: null,
    closing: false,
    nextId: s.nextId + 1,
  };
}

function reduce(s: Dialogue, e: DialogueEvent): Dialogue {
  switch (e.type) {
    case "say": {
      const active = s.pending ?? (s.closing ? null : s.current);
      if (!canReplace(active?.kind ?? null, e.line.kind)) return s;
      const settled =
        !s.current ||
        s.closing ||
        s.current.kind === "ambient" ||
        e.now - s.current.shownAt >= MIN_VISIBLE_MS;
      return settled ? show(s, e.line, e.now) : { ...s, pending: e.line };
    }
    case "promote":
      return s.pending ? show(s, s.pending, e.now) : s;
    case "close":
      return s.current ? { ...s, closing: true } : s;
    case "clear":
      return s.closing ? show(s, s.pending, e.now) : s;
  }
}

/** True while the user has text in a focused field: greetings can wait. */
function isTyping(): boolean {
  const el = document.activeElement;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el.value !== "";
  return el instanceof HTMLElement && el.isContentEditable;
}

/* ---------- Public API ---------- */

export interface GreetOptions {
  /** Real counts. `total: 0` leaves the talking to <BasketEmptyState>. */
  stats: DrawerStats;
  /** Overrides this browser's memory, e.g. from a flag on the user's row. */
  firstVisit?: boolean;
}

export interface FailureOptions {
  count?: number;
  /** Why, so Basket can say something useful. The item must already be saved for the last two. */
  reason?: FailureReason;
  onRetry?: () => void;
}

export interface BasketApi {
  /** Basket's current expression. */
  state: BasketState;
  line: BasketLine | null;
  visible: boolean;
  isSpeaking: boolean;
  closing: boolean;
  /** What the empty drawer should say. */
  emptyMessage: string;

  /** Once per session, however often it's called. */
  greet: (options: GreetOptions) => void;
  /** Right after the user adds something. */
  uploadStarted: (added: KindCounts) => void;
  /** Once per batch. `stats` must be queried after the batch was saved. */
  uploadFinished: (processed: KindCounts, stats?: DrawerStats, into?: SortedInto[]) => void;
  uploadFailed: (options?: FailureOptions) => void;
  /** A statistic the user hasn't heard yet. Silent if there isn't one. */
  shareStat: (stats: DrawerStats) => void;
  /** Escape hatch for future features. Same rules apply. */
  say: (line: BasketLine) => void;
  dismiss: () => void;
}

interface InternalApi {
  hold: (held: boolean) => void;
}

const ApiContext = createContext<BasketApi | null>(null);
const InternalContext = createContext<InternalApi | null>(null);

function useRequired<T>(value: T | null): T {
  if (value === null) throw new Error("Basket: wrap this part of the app in <BasketProvider>.");
  return value;
}
export const useBasket = (): BasketApi => useRequired(useContext(ApiContext));
export const useBasketInternal = (): InternalApi => useRequired(useContext(InternalContext));

export function BasketProvider({ children }: { children: ReactNode }) {
  const [dialogue, dispatch] = useReducer(reduce, SILENT);
  const [held, setHeld] = useState(false);
  const [emptyMessage, setEmptyMessage] = useState<string>(LINES.empty[0]);
  const lastText = useRef<string | null>(null);
  const lastTotal = useRef<number | null>(null);
  const { current, pending, closing } = dialogue;
  const currentId = current?.id;

  // Timers follow from state, so remounts and Strict Mode can't strand a bubble.
  useEffect(() => {
    if (!current || closing || held) return;
    const ms = current.duration === undefined
      ? readingTime(current.message + (current.detail ?? ""))
      : current.duration;
    if (ms === null) return;
    const timer = setTimeout(() => dispatch({ type: "close" }), ms);
    return () => clearTimeout(timer);
  }, [current, closing, held]);

  useEffect(() => {
    if (!current || !pending || closing) return;
    const wait = Math.max(0, current.shownAt + MIN_VISIBLE_MS - Date.now());
    const timer = setTimeout(() => dispatch({ type: "promote", now: Date.now() }), wait);
    return () => clearTimeout(timer);
  }, [current, pending, closing]);

  useEffect(() => {
    if (!closing) return;
    const timer = setTimeout(() => dispatch({ type: "clear", now: Date.now() }), EXIT_MS);
    return () => clearTimeout(timer);
  }, [closing]);

  // A bubble that leaves under the pointer never fires pointerleave.
  useEffect(() => setHeld(false), [currentId]);

  const silent = useRef(true);
  useEffect(() => {
    silent.current = current === null;
  }, [current]);

  const say = useCallback((line: BasketLine) => {
    silent.current = false;
    dispatch({ type: "say", line, now: Date.now() });
  }, []);
  const dismiss = useCallback(() => dispatch({ type: "close" }), []);

  const pick = useCallback((pool: readonly string[]) => {
    const text = pickLine(pool, lastText.current);
    lastText.current = text;
    return text;
  }, []);

  const actions = useMemo(() => {
    const canInterject = () => silent.current && !isTyping();

    return {
      greet({ stats, firstVisit }: GreetOptions) {
        lastTotal.current ??= stats.total;
        if (memory.wasGreeted()) return;
        const isNew = firstVisit ?? !memory.hasMet();

        if (stats.total === 0) {
          // The empty state introduces him, so there's only ever one bubble.
          if (isNew) setEmptyMessage(LINES.welcome[0]);
        } else {
          if (!canInterject()) return;
          const stat = isNew ? null : pickStat(stats, memory.toldStats());
          if (stat) memory.addStat(stat.key);
          say({
            kind: "ambient",
            message: pick(isNew ? LINES.welcome : LINES.returning),
            detail: stat?.text,
            state: "talking",
          });
        }
        memory.setMet();
        memory.setGreeted();
      },

      uploadStarted(added: KindCounts) {
        const count = sumCounts(added);
        if (count === 0) return;
        const pool =
          count > 1
            ? LINES.uploadMany
            : isCount(added.screenshot)
              ? [...LINES.uploadScreenshot, ...LINES.uploadOne]
              : LINES.uploadOne;
        say({ kind: "upload", message: pick(pool), state: "talking" });
      },

      uploadFinished(processed: KindCounts, stats?: DrawerStats, into: SortedInto[] = []) {
        const count = sumCounts(processed);
        if (count === 0) return;

        if (stats && isCount(stats.total)) {
          // Lowest plausible "before", so overlapping batches can't skip a milestone.
          const before = Math.min(lastTotal.current ?? Infinity, stats.total - count);
          lastTotal.current = stats.total;
          const milestone = crossedMilestone(before, stats.total);
          if (milestone && !memory.milestones().includes(String(milestone))) {
            memory.addMilestone(milestone);
            say({
              kind: "done",
              message: milestoneLine(stats.total),
              state: "celebrating",
            });
            return;
          }
        }
        if (into.length > 0) {
          const line = sortedLine(into, lastText.current);
          lastText.current = line.message;
          say({ kind: "done", ...line, state: "happy" });
          return;
        }
        say({
          kind: "done",
          message:
            count === 1
              ? pick(LINES.done)
              : `Hey! I just helped organize your ${describeCounts(processed)}!`,
          state: "happy",
        });
      },

      uploadFailed({ count = 1, reason = "unsure", onRetry }: FailureOptions = {}) {
        say({
          kind: "error",
          message: failureLine(reason, count, onRetry !== undefined),
          state: "idle",
          duration: null,
          action: onRetry && {
            label: "Try again",
            onSelect: () => {
              dispatch({ type: "close" });
              onRetry();
            },
          },
        });
      },

      shareStat(stats: DrawerStats) {
        if (!canInterject()) return;
        const stat = pickStat(stats, memory.toldStats());
        if (!stat) return;
        memory.addStat(stat.key);
        say({ kind: "ambient", message: stat.text, state: "talking" });
      },
    };
  }, [pick, say]);

  const visible = current !== null && !closing;
  const api = useMemo<BasketApi>(
    () => ({
      ...actions,
      say,
      dismiss,
      emptyMessage,
      line: current,
      closing,
      visible,
      isSpeaking: visible,
      state: visible ? current.state : "idle",
    }),
    [actions, say, dismiss, emptyMessage, current, closing, visible],
  );
  const internal = useMemo<InternalApi>(() => ({ hold: setHeld }), []);

  return (
    <ApiContext value={api}>
      <InternalContext value={internal}>
        {children}
        {/* Always mounted, so screen readers announce each line once, politely */}
        <div className={styles.srOnly} role="status">
          {visible ? [current.message, current.detail].filter(Boolean).join(" ") : ""}
        </div>
      </InternalContext>
    </ApiContext>
  );
}
