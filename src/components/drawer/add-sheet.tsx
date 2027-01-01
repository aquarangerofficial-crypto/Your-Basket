import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ACCEPT, MAX_BYTES, canKeep } from "../../lib/files";
import type { Drawer } from "../../lib/use-drawer";
import { canWatch } from "../../lib/use-watch";
import { Icon } from "./icons";
import { Sheet } from "./sheet";

export function AddSheet({ drawer, start, keep, onFolders, onClose }: { drawer: Drawer; /** What was typed before, and where to keep what is typed now. */ start: string; keep: (text: string) => void; onFolders: () => void; onClose: () => void }) {
  const [chosen, setChosen] = useState<{ files: File[]; skipped: number } | null>(null);
  const folder = useRef<HTMLInputElement>(null);
  const pickFolder = (e: ChangeEvent<HTMLInputElement>) => {
    const all = [...(e.target.files ?? [])].filter((f) => !f.name.startsWith("."));
    const files = all.filter((f) => canKeep(f.name) && f.size > 0 && f.size <= MAX_BYTES);
    e.target.value = "";
    setChosen({ files, skipped: all.length - files.length });
  };
  const [text, setText] = useState(start);
  const files = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = [...(e.target.files ?? [])];
    if (picked.length === 0) return;
    onClose();
    void drawer.addFiles(picked);
  };
  const change = (v: string) => { keep(v); setText(v); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const kept = text;
    change("");
    onClose();
    // Nothing typed is ever lost: a failed save puts it back for next time
    if (!(await drawer.addText(kept))) keep(kept);
  }

  return (
    <Sheet label="Add something" onClose={onClose}>
      <h2>Add something</h2>
        <>
          <button type="button" className="pick" onClick={() => files.current?.click()}>
            <Icon name="photo" size={28} />
            <span>Choose photos or files<small>Pictures, PDFs, Word files, videos and text, up to 32 MB each</small></span>
          </button>
          <button type="button" className="pick camera" onClick={() => camera.current?.click()}><Icon name="camera" size={28} /><span>Take a photo</span></button>
          <input ref={camera} id="camera" type="file" hidden accept="image/*" capture="environment" onChange={pick} />
          <input ref={files} id="files" type="file" multiple hidden accept={ACCEPT}
            onChange={pick} />
          <button type="button" className="pick folder" onClick={() => folder.current?.click()}><Icon name="folder" size={28} /><span>Add a whole folder<small>Everything I can keep in it, all at once</small></span></button>
          <input ref={folder} id="folder-files" type="file" hidden multiple {...{ webkitdirectory: "" }} onChange={pickFolder} />
          {chosen && (
            <div className="bin-choice" data-guess>
              <div>
                <p><b>{chosen.files.length === 0 ? "There's nothing in there I can keep." : `Add ${chosen.files.length.toLocaleString()} ${chosen.files.length === 1 ? "file" : "files"}?`}</b>{chosen.skipped > 0 && ` ${chosen.skipped.toLocaleString()} of another kind will be left out.`}</p>
                {chosen.files.length > 20 && <p className="soft">Each one counts toward this month's sorting. Anything over the limit is saved, and sorted next month.</p>}
                <div className="actions">
                  {chosen.files.length > 0 && <button type="button" onClick={() => { onClose(); void drawer.addFiles(chosen.files); }}>Add them</button>}
                  <button type="button" onClick={() => setChosen(null)}>{chosen.files.length > 0 ? "Cancel" : "OK"}</button>
                </div>
              </div>
            </div>
          )}
          {canWatch() && <button type="button" className="text-button start" onClick={onFolders}>Pick up files from this computer by itself</button>}
          <p className="hint">Everything gets sorted by itself, even if you close this. I only see what you add: a website can't watch your camera roll.</p>
        </>
      <form onSubmit={submit}>
        <label htmlFor="composer">Or paste a link, or write a note</label>
        <textarea id="composer" rows={4} value={text} onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form!.requestSubmit(); }} />
        <p className="hint">For links, a few words on what it is help me sort it: I see the address, not the page.</p>
        <button className="primary" disabled={!text.trim()}>Put it away</button>
      </form>
    </Sheet>
  );
}
