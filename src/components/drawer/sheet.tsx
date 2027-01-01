import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./icons";

/** A native modal dialog: focus trapping, Escape and the backdrop come with it. */
export function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="sheet-body">
        <button type="button" className="icon-button sheet-close" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        {children}
      </div>
    </dialog>
  );
}
