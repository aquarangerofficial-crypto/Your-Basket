import { useState } from "react";
import { BINS, GROUPS, binsIn, isLastResort, type Bin, type Group } from "../../lib/bins";
import type { Item } from "../../lib/item";
import { BinIcon } from "./bin-icon";

export function BinsSection({ items, onOpen }: { items: readonly Item[]; onOpen: (bin: Bin) => void }) {
  const [all, setAll] = useState(false);
  const counts = new Map<Bin, number>();
  for (const i of items) if (i.status === "organized") counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  const groups = (Object.keys(GROUPS) as Group[])
    .map((g) => ({ g, bins: binsIn(g).filter((b) => counts.has(b) || (all && !isLastResort(b))) }))
    .filter(({ bins }) => bins.length > 0);

  return (
    <section className="bins">
      <div className="section-head">
        <h2>Bins</h2>
        <button type="button" className="text-button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show only used" : "Show all Bins"}</button>
      </div>
      {groups.length === 0 && <p className="soft">Bins appear here on their own as things get sorted.</p>}
      {groups.map(({ g, bins }) => (
        <div key={g}>
          <h3>{GROUPS[g]}</h3>
          <ul>
            {bins.map((b) => {
              const n = counts.get(b) ?? 0;
              return (
                <li key={b}>
                  <button type="button" data-empty={n === 0 || undefined} onClick={() => onOpen(b)}>
                    <BinIcon bin={b} filled={n > 0} />
                    <b>{BINS[b].label}</b>
                    <small>{n === 0 ? "Empty" : n}</small>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
