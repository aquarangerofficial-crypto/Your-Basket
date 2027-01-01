import { useEffect, useState, type FormEvent } from "react";
import { ApiError, call, type Me, type SiteConfig } from "../../lib/api";
import { turnOff } from "../../lib/notify";
import { NotifySetting } from "../drawer/activity-sheet";
import { Sheet } from "../drawer/sheet";

const size = (bytes: number) => (bytes < 1e6 ? "under 1 MB" : bytes < 1e9 ? `${Math.round(bytes / 1048576)} MB` : `${(bytes / 1073741824).toFixed(1)} GB`);

export function AccountSheet({ site, onSignedOut, onClose }: { site: SiteConfig; onSignedOut: () => void; onClose: () => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState("");
  useEffect(() => { void call<Me>("GET", "/me").then(setMe, () => setProblem("Your details couldn't be loaded.")); }, []);

  async function signOut() {
    // This device shouldn't go on hearing about an account it is signed out of
    await turnOff().catch(() => {});
    await call("POST", "/auth/sign-out", {}).then(onSignedOut, () => setProblem("That didn't work. Try again."));
  }
  async function deleteAccount(e: FormEvent) {
    e.preventDefault();
    try {
      await call("POST", "/auth/delete-user", password ? { password } : {});
      onSignedOut();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setProblem(code === "INVALID_PASSWORD" ? "That password isn't right." : code === "SESSION_EXPIRED" || code === "SESSION_NOT_FRESH" ? "To be safe, sign out and in again first, then delete." : "That didn't work. Try again in a moment.");
    }
  }
  return (
    <Sheet label="Your account" onClose={onClose}>
      <h2>Your account</h2>
      {me && (
        <dl>
          <div><dt>Email</dt><dd>{me.email}</dd></div>
          <div><dt>Sorted this month</dt><dd>{me.sorts} of {me.sortsPerMonth}</dd></div>
          <div><dt>Space used</dt><dd>{size(me.bytes)} of {size(me.storageBytes)}</dd></div>
        </dl>
      )}
      <NotifySetting />
      {problem && <p role="alert" className="problem">{problem}</p>}
      <div className="actions">
        <button type="button" onClick={() => void signOut()}>Sign out</button>
        {!deleting && <button type="button" className="danger" onClick={() => setDeleting(true)}>Delete my account</button>}
      </div>
      {deleting && (
        <form onSubmit={deleteAccount} className="callout">
          <p><b>This deletes your account and everything in your basket, for good.</b> Save copies of anything you want to keep first.</p>
          <label htmlFor="confirm-password">Your password{site.google && " (leave empty if you use Google)"}</label>
          <input id="confirm-password" type="password" required={!site.google} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="actions"><button className="danger">Delete everything</button><button type="button" onClick={() => setDeleting(false)}>Keep it</button></div>
        </form>
      )}
      <p className="soft"><a href="/privacy">Privacy</a> and <a href="/terms">terms</a></p>
    </Sheet>
  );
}
