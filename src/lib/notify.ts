/** Notifications from the server, which arrive even when the site is closed. */
import { call } from "./api";

export type NotifyState =
  | "unsupported"
  | "home-screen" // iPhone and iPad allow them only once added to the Home Screen
  | "ask" | "on" | "blocked";

let pushKey: string | null = null;
export const setPushKey = (key: string | null) => { pushKey = key; };

const isApple = () => /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isInstalled = () => matchMedia("(display-mode: standalone)").matches;
const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const registration = () => navigator.serviceWorker.getRegistration();

export async function notifyState(): Promise<NotifyState> {
  if (!pushKey) return "unsupported";
  if (isApple() && !isInstalled()) return "home-screen";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  const subscribed = await (await registration())?.pushManager.getSubscription();
  return Notification.permission === "granted" && subscribed ? "on" : "ask";
}

/** Call from a click. */
export async function turnOn(): Promise<NotifyState> {
  try {
    if ((await Notification.requestPermission()) === "granted") {
      const r = await navigator.serviceWorker.ready;
      const s = (await r.pushManager.getSubscription()) ?? (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(pushKey!) }));
      await call("POST", "/push", s.toJSON());
    }
  } catch (e) { console.warn("Notifications couldn't be turned on", e); }
  return notifyState();
}

export async function turnOff(): Promise<NotifyState> {
  const s = await (await registration())?.pushManager.getSubscription();
  if (s) {
    await call("DELETE", "/push", { endpoint: s.endpoint }).catch(() => {});
    await s.unsubscribe();
  }
  return notifyState();
}
