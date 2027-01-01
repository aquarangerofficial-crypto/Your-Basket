import { useState } from "react";
import { assetUrl } from "../../lib/api";
import { isShowable } from "../../lib/files";
import { BINS, GROUPS, binsIn, type Bin, type Group } from "../../lib/bins";
import { dayLabel, isGuess, parseDate, type Item } from "../../lib/item";
import type { Drawer } from "../../lib/use-drawer";
import { pictureOf } from "./item-tile";
import { BinIcon } from "./bin-icon";
import { Sheet } from "./sheet";

export function ItemSheet({ item, drawer, onClose }: { item: Item; drawer: Drawer; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const picture = isShowable(item.contentType) && item.assetId ? assetUrl(item.assetId) : pictureOf(item);
  const isNote = item.kind === "note";
  const added = new Date(item.createdAt).toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });

  async function copy() {
    const facts = item.details.map((d) => `${d.label}: ${d.value}`).join("\n");
    try {
      await navigator.clipboard.writeText([item.title, item.summary, facts, item.url, item.note || item.text].filter(Boolean).join("\n\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* refused: the text is on screen to select */ }
  }

  return (
    <Sheet label={item.title} onClose={onClose}>
      {item.contentType?.startsWith("video/") && item.assetId
        ? <video className="full" src={assetUrl(item.assetId)} controls playsInline />
        : picture && <img className="full" src={picture} alt={item.summary || item.title} />}

      {/* Uncontrolled: a result arriving mid-edit must not replace what's being typed */}
      <Field key={`title-${item.title}`} id="title" label="Name" value={item.title} onSave={(title) => title.trim() && drawer.edit(item.id, { title: title.trim().slice(0, 200) })} big />

      {item.status === "processing" && <p className="soft">Basket is still sorting this one.</p>}
      {item.status === "failed" && (
        <p className="callout">It's safely saved, but not sorted yet. Pick a Bin below, or <button type="button" className="text-button" onClick={() => { onClose(); drawer.sort([item.id]); }}>have Basket try again</button>.</p>
      )}
      {item.status !== "processing" && (
        <div className="bin-choice" data-guess={isGuess(item) || undefined}>
          {item.status === "organized" && <BinIcon bin={item.category} filled />}
          <div>
            {isGuess(item) && <p><b>I think this goes in {BINS[item.category].label}.</b> Did I get that right?</p>}
            <label htmlFor="bin">{item.status === "failed" ? "Choose a Bin" : isGuess(item) ? "Or move it to" : "Bin"}</label>
            <select id="bin" value={item.status === "failed" ? "" : item.category} onChange={(e) => drawer.edit(item.id, { category: e.target.value as Bin })}>
              {item.status === "failed" && <option value="" disabled>Choose…</option>}
              {(Object.keys(GROUPS) as Group[]).map((g) => (
                <optgroup key={g} label={GROUPS[g]}>{binsIn(g).map((b) => <option key={b} value={b}>{BINS[b].label}</option>)}</optgroup>
              ))}
            </select>
            {isGuess(item) && (
              <div className="actions">
                <button type="button" onClick={() => drawer.edit(item.id, { category: item.category })}>Yes, that's right</button>
                {item.secondBin && <button type="button" onClick={() => drawer.edit(item.id, { category: item.secondBin! })}>Move to {BINS[item.secondBin].label}</button>}
              </div>
            )}
            {item.userSorted ? <p className="soft">You chose this Bin, so it stays here.</p> : item.reason && <p className="soft">{item.reason}</p>}
          </div>
        </div>
      )}
      {item.summary && <p>{item.summary}</p>}
      {item.url && (/^https:\/\//.test(item.url)
        ? <p><a href={item.url} target="_blank" rel="noreferrer">{item.url}</a></p>
        : <p className="break">{item.url}</p>)}

      {(item.details.length > 0 || item.eventDate) && (
        <dl>
          {item.eventDate && <div><dt>Date</dt><dd>{dayLabel(item.eventDate)}</dd></div>}
          {item.details.map((d, i) => <div key={i}><dt>{d.label}</dt><dd>{d.value}</dd></div>)}
        </dl>
      )}

      <div>
        <label htmlFor="date">Date to remember</label>
        <input id="date" type="date" value={item.eventDate ?? ""} onChange={(e) => drawer.edit(item.id, { eventDate: parseDate(e.target.value) })} />
      </div>
      <Field key={`note-${item.note}`} id="note" label={isNote ? "Your note" : "Add a note"} value={item.note} rows={isNote ? 6 : 2} onSave={(note) => drawer.edit(item.id, { note })} />
      <label className="check"><input id="private" type="checkbox" checked={item.isPrivate} onChange={(e) => drawer.edit(item.id, { isPrivate: e.target.checked })} /> Hide its preview</label>

      {item.text && !isNote && <details><summary>Text in this {item.kind}</summary><p className="pre">{item.text}</p></details>}
      {item.tags.length > 0 && <p className="soft">Keywords: {item.tags.join(", ")}</p>}
      <p className="soft">Added {added}{item.fileName && <> as <span className="break">{item.fileName}</span></>}</p>

      <div className="actions">
        {item.assetId && <button type="button" onClick={() => drawer.saveCopy(item)}>Save a copy</button>}
        <button type="button" onClick={() => void copy()}>{copied ? "Copied" : "Copy text"}</button>
        {item.status === "organized" && <button type="button" onClick={() => { onClose(); drawer.sort([item.id]); }}>Sort again</button>}
        <button type="button" className="danger" onClick={() => { onClose(); drawer.remove(item.id); }}>Take out</button>
      </div>
    </Sheet>
  );
}

function Field({ id, label, value, rows = 1, big, onSave }: { id: string; label: string; value: string; rows?: number; big?: boolean; onSave: (v: string) => void }) {
  const save = (v: string) => { if (v !== value) onSave(v); };
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      {rows === 1
        ? <input id={id} className={big ? "big" : undefined} defaultValue={value} onBlur={(e) => save(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
        : <textarea id={id} rows={rows} defaultValue={value} onBlur={(e) => save(e.target.value)} />}
    </div>
  );
}
