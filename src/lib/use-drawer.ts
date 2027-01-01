import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBasket, type FailureReason, type KindCounts } from "../components/basket";
import { intoBins, summary, type Activity } from "./activity";
import { ApiError, assetUrl, call, listen } from "./api";
import { pdfThumb } from "./files";
import { statsOf, type Item } from "./item";
import { guessKind } from "./kinds";

export type Connection = "connecting" | "slow" | "ready" | "lost";
export interface Notice {
  id: number;
  text: string;
  undo?: () => void;
  /** A finished batch: tapping opens where it went. */
  sorted?: Activity["groups"];
}

const UPLOADS_AT_ONCE = 3;
const kindsOf = (items: readonly { kind: Item["kind"] }[]) =>
  items.reduce<KindCounts>((n, i) => ({ ...n, [i.kind]: (n[i.kind] ?? 0) + 1 }), {});
/** Basket and the newest things are at the top of the page. */
const toTop = () =>
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

const PROBLEM: Record<string, string> = {
  full: "there's no room left", "too-large": "it's over 32 MB", unsupported: "I can't keep that kind of file yet", invalid: "it's empty",
};

export function useDrawer(onSignedOut: () => void) {
  const basket = useBasket();
  const [connection, setConnection] = useState<Connection>("connecting");
  const [items, setItems] = useState<Item[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [saving, setSaving] = useState(0);
  const latest = useRef<Item[]>([]);
  useEffect(() => { latest.current = items; }, [items]);

  const tell = useCallback((text: string, undo?: () => void) => setNotice({ id: Date.now(), text, undo }), []);
  const closeNotice = useCallback(() => setNotice(null), []);

  const merge = useCallback((changed: readonly Item[], gone: readonly string[] = []) => {
    setItems((old) => {
      const ids = new Set([...gone, ...changed.map((i) => i.id)]);
      return [...changed, ...old.filter((i) => !ids.has(i.id))].sort((a, b) => b.createdAt - a.createdAt);
    });
  }, []);

  /* ---------- Connect ---------- */

  const { greet, uploadFinished, uploadFailed, uploadStarted, dismiss } = basket;
  const sortAgain = useRef<(ids: string[]) => void>(() => {});
  useEffect(() => {
    let live = true;
    const slow = setTimeout(() => setConnection((c) => (c === "connecting" ? "slow" : c)), 8_000);
    const load = async () => {
      try {
        const [a, b] = await Promise.all([call<{ items: Item[] }>("GET", "/items"), call<{ activity: Activity[] }>("GET", "/activity")]);
        if (!live) return;
        latest.current = a.items;
        setItems(a.items);
        setActivity(b.activity);
        setConnection("ready");
        const stats = statsOf(a.items);
        // Only unsorted things isn't the same as empty, so don't greet it as if it were
        if (a.items.length === 0 || stats.total > 0) greet({ stats });
      } catch (e) {
        if (live && e instanceof ApiError && e.status === 401) onSignedOut();
      }
    };
    const stop = listen({
      hello: () => void load(),
      items: (e) => merge(e.items, e.gone),
      sorted: ({ activity: a, items: done }) => {
        merge(done);
        setActivity((old) => [a, ...old.filter((x) => x.id !== a.id)]);
        const all = [...done, ...latest.current.filter((i) => !done.some((d) => d.id === i.id))];
        uploadFinished(kindsOf(done), statsOf(all), intoBins(a.groups));
        setNotice((n) => (n && !n.sorted ? n : { id: Date.now(), text: summary(a.groups), sorted: a.groups })); // never cover a problem or an undo
      },
      trouble: ({ ids, reason }) => uploadFailed({ count: ids.length, reason: reason as FailureReason, onRetry: reason === "limit" ? undefined : () => sortAgain.current(ids) }),
      closed: () => void call("GET", "/me").then(() => setConnection("lost"), (e: unknown) => (e instanceof ApiError && e.status === 401 ? onSignedOut() : setConnection("lost"))),
    });
    return () => { live = false; clearTimeout(slow); stop(); };
  }, [greet, merge, onSignedOut, uploadFinished, uploadFailed]);

  /* ---------- Add ---------- */

  const problemText = useCallback((e: unknown, otherwise: string) => {
    const code = e instanceof ApiError ? e.code : "server";
    if (e instanceof ApiError && e.status === 401) onSignedOut();
    return code === "full" ? "Your basket is full. Take something out and try again."
      : code === "offline" ? "You seem to be offline. Try again when you're connected." : otherwise;
  }, [onSignedOut]);

  const addText = useCallback(async (text: string): Promise<boolean> => {
    if (!text.trim()) return false;
    toTop();
    uploadStarted({ [/^https?:\/\/\S+/i.test(text.trim()) ? "link" : "note"]: 1 });
    try {
      merge([(await call<{ item: Item }>("POST", "/items", { text })).item]);
      return true;
    } catch (e) {
      dismiss();
      tell(problemText(e, "That didn't save. Try again in a moment."));
      return false;
    }
  }, [dismiss, merge, problemText, tell, uploadStarted]);

  /** `byItself`: picked up from a folder, so don't scroll, chat or fuss over duplicates. */
  const addFiles = useCallback(async (files: File[], { byItself = false } = {}): Promise<{ full: boolean; failed: File[] }> => {
    if (files.length === 0) return { full: false, failed: [] };
    if (!byItself) { toTop(); uploadStarted(kindsOf(files.map((f) => ({ kind: guessKind(f) })))); }
    setSaving((n) => n + files.length);
    const problems: string[] = [];
    /** Worth trying again later, unlike a kind of file we don't keep. */
    const failed: File[] = [];
    let twins = 0, saved = 0, full = false;
    const batch = await call<{ id: string }>("POST", "/batches").catch(() => null);
    const waiting = [...files];
    const upload = async () => {
      for (let file = waiting.shift(); file; file = waiting.shift()) {
        try {
          const form = new FormData();
          form.set("file", file);
          if (batch) form.set("batch", batch.id);
          const thumb = /\.pdf$/i.test(file.name) ? await pdfThumb(file) : null;
          if (thumb) form.set("thumb", thumb, "thumb.jpg");
          merge([(await call<{ item: Item }>("POST", "/files", form)).item]);
          saved++;
        } catch (e) {
          const code = e instanceof ApiError ? e.code : "server";
          if (e instanceof ApiError && e.status === 401) onSignedOut();
          if (code === "duplicate") twins++;
          else {
            if (code === "full") full = true;
            if (!(code in PROBLEM) || code === "full") failed.push(file);
            problems.push(`“${file.name}” isn't in your basket: ${PROBLEM[code] ?? (code === "offline" ? "you seem to be offline" : "the upload didn't go through")}.`);
          }
        } finally {
          setSaving((n) => n - 1);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(UPLOADS_AT_ONCE, files.length) }, upload));
    if (batch) void call("POST", `/batches/${batch.id}/close`).catch(() => {}); // closes by itself in time
    if (twins > 0 && !byItself) problems.push(twins === 1 && files.length === 1 ? "That one's already in your basket." : `${twins} ${twins === 1 ? "was" : "were"} already in your basket.`);
    if (problems.length > 0) tell(problems.slice(0, 3).join(" ") + (problems.length > 3 ? ` And ${problems.length - 3} more.` : ""));
    if (saved === 0 && !byItself) dismiss();
    return { full, failed };
  }, [dismiss, merge, onSignedOut, tell, uploadStarted]);

  // Leaving mid-upload would lose the files that aren't saved yet
  useEffect(() => {
    if (saving === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saving]);

  /* ---------- Change ---------- */

  const sort = useCallback((ids: string[]) => {
    const again = latest.current.filter((i) => ids.includes(i.id) && i.status !== "processing");
    if (again.length === 0) return;
    toTop();
    uploadStarted(kindsOf(again));
    merge(again.map((i) => ({ ...i, status: "processing" as const })));
    call("POST", "/items/sort", { ids: again.map((i) => i.id) }).catch((e) => { merge(again); dismiss(); tell(problemText(e, "That didn't work. Try again in a moment.")); });
  }, [dismiss, merge, problemText, tell, uploadStarted]);
  useEffect(() => { sortAgain.current = sort; }, [sort]);

  const edit = useCallback((id: string, fields: Partial<Item>) => {
    const before = latest.current.find((i) => i.id === id);
    if (!before) return;
    const moved = "category" in fields ? { userSorted: true, ...(before.status === "failed" && { status: "organized" as const }) } : {};
    merge([{ ...before, ...fields, ...moved }]);
    call<{ item: Item }>("PATCH", `/items/${id}`, fields).then(({ item }) => merge([item]), (e) => { merge([before]); tell(problemText(e, "That didn't save. Try again in a moment.")); });
  }, [merge, problemText, tell]);

  const remove = useCallback((id: string) => {
    const item = latest.current.find((i) => i.id === id);
    if (!item) return;
    merge([], [id]);
    call("DELETE", `/items/${id}`).then(() => {
      tell(`“${item.title}” is out of your basket.`, () => {
        setNotice(null);
        call("POST", `/items/${id}/restore`).catch(() => tell("It couldn't be put back."));
      });
    }, (e) => { merge([item]); tell(problemText(e, "That didn't work. Try again in a moment.")); });
  }, [merge, problemText, tell]);
  useEffect(() => {
    if (!notice?.undo) return;
    const timer = setTimeout(() => setNotice((n) => (n?.id === notice.id ? null : n)), 9_000);
    return () => clearTimeout(timer);
  }, [notice]);

  const saveCopy = useCallback((item: Item) => {
    const a = document.createElement("a");
    a.href = `${assetUrl(item.id)}?download=1`;
    a.download = item.fileName ?? item.title;
    a.click();
  }, []);

  const markSeen = useCallback(() => {
    setActivity((old) => (old.some((a) => !a.seen) ? old.map((a) => ({ ...a, seen: true })) : old));
    void call("POST", "/activity/seen").catch(() => {});
  }, []);

  /* ---------- Progress: how many of the current rush are done ---------- */

  const processing = items.filter((i) => i.status === "processing").length;
  const [peak, setPeak] = useState(0);
  if (processing > peak || (processing === 0 && peak !== 0)) setPeak(processing);
  const progress = useMemo(() => (processing > 0 ? { done: Math.max(0, peak - processing), total: Math.max(peak, processing) } : null), [peak, processing]);

  return { connection, items, activity, progress, saving, notice, tell, closeNotice, addText, addFiles, sort, edit, remove, saveCopy, markSeen };
}
export type Drawer = ReturnType<typeof useDrawer>;
