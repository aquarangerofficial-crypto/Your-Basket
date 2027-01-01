import { useState } from "react";
import type { Watch } from "../../lib/use-watch";
import type { Found } from "../../lib/watch";
import { Sheet } from "./sheet";

export function FoldersSheet({ watch, onClose }: { watch: Watch; onClose: () => void }) {
  const [chosen, setChosen] = useState<{ handle: FileSystemDirectoryHandle; found: Found[] } | null>(null);
  const start = (skip: Found[]) => { void watch.add(chosen!.handle, skip); setChosen(null); };
  const n = chosen?.found.length ?? 0;
  return (
    <Sheet label="Folders on this computer" onClose={onClose}>
      <h2>Folders on this computer</h2>
      <p>Choose a folder, and new photos and files in it get added and sorted by themselves while Your Basket is open. I only read: nothing on your computer is moved, changed or deleted.</p>
      {watch.paused && <p className="callout">{watch.paused} <button type="button" className="text-button" onClick={() => void watch.resume()}>Carry on</button></p>}
      {chosen && (
        <div className="bin-choice" data-guess>
          <div>
            <p><b>{chosen.handle.name}</b> has {n === 0 ? "nothing I can add yet" : `${n.toLocaleString()} ${n === 1 ? "file" : "files"} I can add`}.</p>
            {n > 0 && <p className="soft">A copy of each one is saved to your basket, and counts toward this month's sorting.</p>}
            <div className="actions">
              <button type="button" onClick={() => start(chosen.found)}>Only new ones from now on</button>
              {n > 0 && <button type="button" onClick={() => start([])}>{n === 1 ? "Add that one too" : `Add all ${n.toLocaleString()} too`}</button>}
              <button type="button" onClick={() => setChosen(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {watch.folders.length > 0 && (
        <ul className="folders">{watch.folders.map((f) => (
          <li key={f.id}><b>{f.name}</b><button type="button" className="text-button" onClick={() => void watch.remove(f.id)}>Stop</button></li>
        ))}</ul>
      )}
      {!chosen && <button type="button" className="primary" onClick={() => void watch.choose().then(setChosen)}>Choose a folder</button>}
    </Sheet>
  );
}
