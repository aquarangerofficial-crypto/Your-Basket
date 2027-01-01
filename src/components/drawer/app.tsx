import { useCallback, useEffect, useRef, useState } from "react";
import { BasketEmptyState, BasketSpot, BigBasket } from "../basket";
import type { Activity } from "../../lib/activity";
import { BINS, isBin, isLastResort, type Bin } from "../../lib/bins";
import { comingUp, dayLabel, isGuess, matches, type ItemKind } from "../../lib/item";
import { useDrawer } from "../../lib/use-drawer";
import { takeShared } from "../../lib/shared";
import { canWatch, useWatch } from "../../lib/use-watch";
import { ActivitySheet } from "./activity-sheet";
import type { SiteConfig } from "../../lib/api";
import { AccountSheet } from "../site/account-sheet";
import { AddSheet } from "./add-sheet";
import { BinIcon } from "./bin-icon";
import { BinsSection } from "./bins-section";
import { FoldersSheet } from "./folders-sheet";
import { Icon } from "./icons";
import { ItemSheet } from "./item-sheet";
import { ItemTile } from "./item-tile";
import { NotifyCard } from "./notify-card";

type Filter = "all" | "guesses" | ItemKind;
const KIND_LABELS: Record<ItemKind, string> = { photo: "Photos", screenshot: "Screenshots", file: "Files", link: "Links", note: "Notes" };

/** "#bin-pets" opens a Bin, so the back button and shared links work. */
type View = Bin | "unsorted" | null;
function viewFromHash(): View {
  const name = location.hash.slice(1);
  const bin = name.replace(/^bin-/, "");
  return name === "unsorted" ? "unsorted" : name.startsWith("bin-") && isBin(bin) ? bin : null;
}
const PAGE = 60;

export function App({ userId, site, onSignedOut }: { userId: string; site: SiteConfig; onSignedOut: () => void }) {
  const drawer = useDrawer(onSignedOut);
  const watch = useWatch(drawer, userId);
  const [showAccount, setShowAccount] = useState(false);
  const composer = useRef("");
  const [showFolders, setShowFolders] = useState(false);
  const { connection, items, progress, notice, addFiles } = drawer;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<View>(viewFromHash);
  const [showActivity, setShowActivity] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const ready = connection === "ready";

  const keepQuery = useRef(false);
  const go = useCallback((next: View) => {
    location.hash = next === null ? "" : next === "unsorted" ? next : `bin-${next}`;
  }, []);
  useEffect(() => {
    const changed = () => {
      setView(viewFromHash());
      setFilter("all");
      if (!keepQuery.current) setQuery("");
      keepQuery.current = false;
      setShown(PAGE);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);

  /** One thing opens itself, one Bin opens the Bin, several open the activity list. */
  const openSorted = useCallback((groups: Activity["groups"]) => {
    const [only] = groups;
    setAdding(false);
    setOpenId(null);
    setShowActivity(groups.length > 1);
    if (groups.length !== 1 || !only) return;
    go(only.bin);
    if (only.itemIds.length === 1) setOpenId(only.itemIds[0]!);
  }, [go]);
  const { closeNotice } = drawer;
  // Shared from another app on the phone
  const { addText } = drawer;
  useEffect(() => {
    if (!ready) return;
    void takeShared().then(({ files, text }) => { if (files.length > 0) void addFiles(files); if (text) void addText(text); });
  }, [ready, addFiles, addText]);
  useEffect(() => {
    if (!notice?.sorted) return;
    const timer = setTimeout(closeNotice, 9000);
    return () => clearTimeout(timer);
  }, [notice, closeNotice]);

  // Drop or paste anywhere
  useEffect(() => {
    if (!ready) return;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const over = (e: DragEvent) => { if (hasFiles(e)) { e.preventDefault(); setDragging(true); } };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      setAdding(false);
      void addFiles([...e.dataTransfer!.files]);
    };
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length > 0) { e.preventDefault(); setAdding(false); void addFiles(files); return; }
      const text = e.clipboardData?.getData("text/plain");
      if (!text?.trim() || (e.target as HTMLElement).closest?.("input, textarea, dialog")) return;
      composer.current = text;
      setAdding(true);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, [ready, addFiles]);

  const unsorted = items.filter((i) => i.status === "failed");
  const canRetry = unsorted.filter((i) => i.failure !== "limit");
  const here = view === null ? items : view === "unsorted" ? unsorted : items.filter((i) => i.status === "organized" && i.category === view);
  const kinds = (Object.keys(KIND_LABELS) as ItemKind[]).filter((k) => here.some((i) => i.kind === k));
  const guesses = here.filter(isGuess);
  // A filter whose last item left falls back to everything
  const current: Filter = filter === "guesses" ? (guesses.length > 0 ? filter : "all") : filter !== "all" && kinds.includes(filter) ? filter : "all";
  const visible = here.filter((i) => (current === "all" || (current === "guesses" ? isGuess(i) : i.kind === current)) && matches(i, query));
  const searching = query.trim() !== "";
  const soon = view === null && !searching ? comingUp(items).slice(0, 3) : [];
  const place = view === null ? "your basket" : view === "unsorted" ? "here" : BINS[view].label;
  const open = items.find((i) => i.id === openId);

  const sheets = (
    <>
      {showActivity && <ActivitySheet drawer={drawer} onOpen={openSorted} onClose={() => setShowActivity(false)} />}
      {showAccount && <AccountSheet site={site} onSignedOut={onSignedOut} onClose={() => setShowAccount(false)} />}
      {showFolders && <FoldersSheet watch={watch} onClose={() => setShowFolders(false)} />}
      {adding && <AddSheet drawer={drawer} start={composer.current} keep={(t) => { composer.current = t; }} onFolders={() => { setAdding(false); setShowFolders(true); }} onClose={() => setAdding(false)} />}
      {open && <ItemSheet key={open.id} item={open} drawer={drawer} onClose={() => setOpenId(null)} />}
      {dragging && <div className="dropzone"><BigBasket className="big-basket" /><p>Drop it right in</p></div>}
      {/* Always mounted so screen readers hear changes */}
      <div className="notice-area" role="status">
        {notice && (
          <div className="notice">
            <span>{notice.text}</span>
            {notice.sorted && <button type="button" onClick={() => { closeNotice(); openSorted(notice.sorted!); }}>Open</button>}
            {notice.undo && <button type="button" onClick={notice.undo}>Undo</button>}
            <button type="button" className="icon-button" aria-label="Dismiss" onClick={drawer.closeNotice}><Icon name="close" size={16} /></button>
          </div>
        )}
      </div>
    </>
  );

  if (!ready && items.length === 0) {
    const text = {
      connecting: "Opening your basket…",
      slow: "Your basket is taking a while to open. It'll appear as soon as it connects.",
      lost: "The connection to your basket dropped. Reload the page to open it again.",
      ready: "",
    }[connection];
    return <main className="middle"><BigBasket className="big-basket" /><p role="status">{text}</p></main>;
  }
  if (items.length === 0 && !progress && drawer.saving === 0)
    return <main className="middle"><div className="corner"><button type="button" className="icon-button" aria-label="Your account" onClick={() => setShowAccount(true)}><Icon name="person" size={26} /></button></div><h1>Your Basket</h1><BigBasket className="big-basket" /><BasketEmptyState onAdd={() => setAdding(true)} />{sheets}</main>;

  const unseen = drawer.activity.filter((a) => !a.seen).length;
  return (
    <main>
      <header>
        {view === null ? (
          <>
            <BigBasket className="header-basket" />
            <h1>Your Basket</h1>
          </>
        ) : (
          <>
            <button type="button" className="icon-button" aria-label="Back to everything" onClick={() => go(null)}><Icon name="back" size={26} /></button>
            {view !== "unsorted" && <BinIcon bin={view} filled={here.length > 0} />}
            <h1>{view === "unsorted" ? "Not sorted yet" : BINS[view].label}</h1>
          </>
        )}
        <button type="button" className="icon-button bell" onClick={() => setShowActivity(true)} aria-label={unseen > 0 ? `Recently sorted, ${unseen} new` : "Recently sorted"}>
          <Icon name="bell" size={26} />{unseen > 0 && <i />}
        </button>
        <button type="button" className="icon-button" aria-label="Your account" onClick={() => setShowAccount(true)}><Icon name="person" size={26} /></button>
        <button type="button" className="primary add" onClick={() => setAdding(true)} disabled={!ready}><Icon name="plus" /> Add something</button>
      </header>
      <BasketSpot><p className="soft">{here.length} {here.length === 1 ? "thing" : "things"} inside</p></BasketSpot>

      {(view === null || here.length > 0) && (
        <div className="search">
          <Icon name="search" />
          <input id="search" type="search" placeholder={`Search ${place}`} aria-label={`Search ${place}`} value={query}
            onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} />
        </div>
      )}

      {connection !== "ready" && <p className="callout">{connection === "lost" ? "The connection dropped. Reload the page to see the latest." : "Showing what was here last time while your basket connects."}</p>}
      {drawer.saving > 0 && <div className="progress"><span>Saving {drawer.saving} {drawer.saving === 1 ? "file" : "files"}. Keep this open until they're in.</span></div>}
      {progress && drawer.saving === 0 && (
        <div className="progress">
          <progress max={progress.total} value={progress.done} aria-label="Sorting" />
          <span>{progress.total === 1 ? "Saved. Sorting it now" : `All saved. Sorted ${progress.done} of ${progress.total}`}</span>
        </div>
      )}
      {canWatch() && watch.folders.length > 0 && view === null && (
        <p className="soft">{watch.paused ? `${watch.paused} ` : `Picking up new files from ${watch.folders.map((f) => f.name).join(", ")} while this is open. `}
          <button type="button" className="text-button" onClick={() => setShowFolders(true)}>Change</button></p>
      )}
      <NotifyCard sortedSomething={drawer.activity.length > 0 && !progress} />

      {unsorted.length > canRetry.length && !progress && <p className="callout">You've used this month's sorting. {unsorted.length - canRetry.length} {unsorted.length - canRetry.length === 1 ? "thing is" : "things are"} saved and will be sorted next month. You can also pick Bins yourself.</p>}
      {canRetry.length > 0 && !progress && (
        <p className="callout">{canRetry.length === 1 ? "1 thing is" : `${canRetry.length} things are`} saved but not sorted yet. <button type="button" className="text-button" onClick={() => drawer.sort(canRetry.map((i) => i.id))}>Try sorting again</button>
          {view !== "unsorted" && <> or <button type="button" className="text-button" onClick={() => go("unsorted")}>take a look</button></>}</p>
      )}

      {soon.length > 0 && (
        <section className="soon">
          <h2>Coming up</h2>
          <ul>{soon.map((i) => <li key={i.id}><button type="button" onClick={() => setOpenId(i.id)}><b>{dayLabel(i.eventDate!)}</b><span>{i.title}</span></button></li>)}</ul>
        </section>
      )}

      {view === null && !searching && <BinsSection items={items} onOpen={go} />}
      {view !== null && view !== "unsorted" && isLastResort(view) && here.some((i) => !i.userSorted) && !progress && (
        <p className="callout">I couldn't tell what these are. <button type="button" className="text-button" onClick={() => drawer.sort(here.filter((i) => !i.userSorted).map((i) => i.id))}>Look again</button></p>
      )}

      {view === null && visible.length > 0 && <h2 className="grid-title">{searching ? "Found" : "Everything, newest first"}</h2>}
      {(kinds.length > 1 || guesses.length > 0) && (
        <nav className="chips" aria-label="Filter">
          <Chip on={current === "all"} onClick={() => setFilter("all")}>All</Chip>
          {guesses.length > 0 && <Chip on={current === "guesses"} onClick={() => setFilter("guesses")}>Worth a check {guesses.length}</Chip>}
          {kinds.length > 1 && kinds.map((k) => <Chip key={k} on={current === k} onClick={() => setFilter(k)}>{KIND_LABELS[k]}</Chip>)}
        </nav>
      )}

      {visible.length > 0 && <ul className="grid">{visible.slice(0, shown).map((i) => <ItemTile key={i.id} item={i} onOpen={() => setOpenId(i.id)} />)}</ul>}
      {visible.length === 0 && searching && (
        <p className="none">Nothing in {place} matches “{query.trim()}”.{view !== null && <> <button type="button" className="text-button" onClick={() => { keepQuery.current = true; go(null); }}>Look everywhere</button></>}</p>
      )}
      {here.length === 0 && view !== null && (
        <div className="none">
          {view !== "unsorted" && <BinIcon bin={view} filled={false} />}
          <p>{view === "unsorted" ? "Everything is sorted." : BINS[view].empty}</p>
          {view !== "unsorted" && !isLastResort(view) && <p className="soft">No need to file anything yourself. Add it, and it finds its own way here.</p>}
        </div>
      )}
      {visible.length > shown && <button type="button" className="more" onClick={() => setShown(shown + PAGE)}>Show more</button>}
      {sheets}
    </main>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick}>{children}</button>;
}
