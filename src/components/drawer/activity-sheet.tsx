import { useEffect, useState } from "react";
import { groupText, timeAgo } from "../../lib/activity";
import { notifyState, turnOff, turnOn, type NotifyState } from "../../lib/notify";
import type { Activity } from "../../lib/activity";
import type { Drawer } from "../../lib/use-drawer";
import { BinIcon } from "./bin-icon";
import { Sheet } from "./sheet";

export function ActivitySheet({ drawer, onOpen, onClose }: { drawer: Drawer; onOpen: (g: Activity["groups"]) => void; onClose: () => void }) {
  // What was new when it opened stays marked while it's being read
  const [fresh] = useState(() => new Set(drawer.activity.filter((a) => !a.seen).map((a) => a.id)));
  const { markSeen } = drawer;
  useEffect(() => markSeen(), [markSeen]);

  return (
    <Sheet label="Recently sorted" onClose={onClose}>
      <h2>Recently sorted</h2>
      {drawer.activity.length === 0 && <p className="soft">When something gets sorted, you'll see where it went here.</p>}
      <ul className="activity">
        {drawer.activity.flatMap((a) => a.groups.map((g) => {
          // Count what is still there, in case something was taken out since
          const left = g.itemIds.filter((id) => drawer.items.some((i) => i.id === id));
          return (
            <li key={a.id + g.bin}>
              <button type="button" disabled={left.length === 0} onClick={() => onOpen([{ ...g, itemIds: left }])}>
                <BinIcon bin={g.bin} filled />
                <span>{groupText(g)}<small>{timeAgo(a.at)}{left.length === 0 && ", since taken out"}</small></span>
                {fresh.has(a.id) && <i aria-label="New" />}
              </button>
            </li>
          );
        }))}
      </ul>
      <NotifySetting />
    </Sheet>
  );
}

export function NotifySetting() {
  const [state, setState] = useState<NotifyState | null>(null);
  useEffect(() => { void notifyState().then(setState); }, []);
  if (!state) return null;
  return (
    <div className="setting">
      <b>Notifications on this device</b>
      {state === "on" && <><p>On. You'll hear when sorting finishes, even when this is closed.</p><button type="button" className="text-button" onClick={() => void turnOff().then(setState)}>Turn off</button></>}
      {state === "ask" && <><p>Get a nudge when sorting finishes, even when this is closed.</p><button type="button" className="primary" onClick={() => void turnOn().then(setState)}>Turn on</button></>}
      {state === "blocked" && <p>Off. You can allow them for this app in your device or browser settings. Everything still shows up here.</p>}
      {state === "home-screen" && <p>On iPhone and iPad they work once Your Basket is on your Home Screen: in Safari, tap Share, then Add to Home Screen, and open it from there.</p>}
      {state === "unsupported" && <p>Not available in this browser. Everything still shows up here.</p>}
    </div>
  );
}
