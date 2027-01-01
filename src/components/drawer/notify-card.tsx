import { useEffect, useState } from "react";
import { notifyState, turnOn } from "../../lib/notify";

const KEY = "basket:notify-asked";
const asked = () => { try { return localStorage.getItem(KEY) !== null; } catch { return true; } };

/** Explains first, asks once, and only after something has been sorted. */
export function NotifyCard({ sortedSomething }: { sortedSomething: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (sortedSomething && !asked()) void notifyState().then((s) => setShow(s === "ask"));
  }, [sortedSomething]);
  if (!show) return null;
  const close = () => { try { localStorage.setItem(KEY, "1"); } catch { /* asks again next time */ } setShow(false); };
  return (
    <div className="callout notify">
      <p><b>Want a nudge when sorting is done?</b> Add things, close the page, and your device will tell you where they went.</p>
      <button type="button" className="primary" onClick={() => void turnOn().then(close)}>Turn on notifications</button>
      <button type="button" className="text-button" onClick={close}>Not now</button>
    </div>
  );
}
