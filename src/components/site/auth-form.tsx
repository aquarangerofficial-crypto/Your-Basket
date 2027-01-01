import { useState, type FormEvent } from "react";
import { ApiError, call, type SiteConfig } from "../../lib/api";

type Mode = "sign-up" | "sign-in" | "forgot";

function explain(e: unknown): string {
  if (!(e instanceof ApiError)) return "Something went wrong. Try again in a moment.";
  switch (e.code) {
    case "INVALID_EMAIL_OR_PASSWORD": return "That email and password don't match. Check both, or reset your password.";
    case "USER_ALREADY_EXISTS": case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL": return "There's already an account with that email. Sign in instead.";
    case "PASSWORD_TOO_SHORT": return "Use at least 10 characters.";
    case "INVALID_EMAIL": return "That doesn't look like an email address.";
    case "EMAIL_NOT_VERIFIED": return "Confirm your email first. I've just sent you the link again.";
    case "INVALID_TOKEN": return "That link has expired. Ask for a new one.";
    case "offline": return "You seem to be offline.";
  }
  return e.status === 429 ? "That's a lot of tries. Wait a minute, then try again." : "Something went wrong. Try again in a moment.";
}

export function AuthForm({ site, onSignedIn }: { site: SiteConfig; onSignedIn: () => void }) {
  const [mode, setMode] = useState<Mode>(site.signups ? "sign-up" : "sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState("");
  const go = (m: Mode) => { setMode(m); setProblem(""); setSent(""); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem("");
    try {
      if (mode === "forgot") {
        await call("POST", "/auth/request-password-reset", { email, redirectTo: "/reset-password" });
        setSent("If there's an account with that email, a link to choose a new password is on its way.");
      } else if (mode === "sign-in") {
        await call("POST", "/auth/sign-in/email", { email, password, callbackURL: "/" });
        onSignedIn();
      } else {
        await call("POST", "/auth/sign-up/email", { email, password, name: email.split("@")[0], callbackURL: "/" });
        if (site.email) setSent(`Almost there. Open the link I sent to ${email} to finish.`);
        else onSignedIn();
      }
    } catch (err) { setProblem(explain(err)); }
    setBusy(false);
  }
  async function google() {
    try {
      const { url } = await call<{ url: string }>("POST", "/auth/sign-in/social", { provider: "google", callbackURL: "/" });
      location.href = url;
    } catch (err) { setProblem(explain(err)); }
  }

  if (sent) return <div className="auth"><p role="status">{sent}</p><button type="button" className="text-button" onClick={() => go("sign-in")}>Back to sign in</button></div>;
  return (
    <div className="auth" id="start">
      <h2>{mode === "sign-up" ? "Get your basket" : mode === "sign-in" ? "Welcome back" : "Reset your password"}</h2>
      {site.google && mode !== "forgot" && <><button type="button" className="google" onClick={() => void google()}>Continue with Google</button><p className="or">or</p></>}
      <form onSubmit={submit}>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        {mode !== "forgot" && <>
          <label htmlFor="password">Password</label>
          <input id="password" type="password" required minLength={mode === "sign-up" ? 10 : 1} autoComplete={mode === "sign-up" ? "new-password" : "current-password"} aria-describedby="password-hint" value={password} onChange={(e) => setPassword(e.target.value)} />
          {mode === "sign-up" && <p className="hint" id="password-hint">At least 10 characters.</p>}
        </>}
        {problem && <p role="alert" className="problem">{problem}</p>}
        <button className="primary" disabled={busy}>{mode === "sign-up" ? "Create my account" : mode === "sign-in" ? "Sign in" : "Send me a link"}</button>
      </form>
      {mode === "sign-up" && <p className="hint">By creating an account you agree to the <a href="/terms">terms</a> and <a href="/privacy">privacy policy</a>.</p>}
      <p>
        {mode === "sign-in" ? (site.signups && <>New here? <button type="button" className="text-button" onClick={() => go("sign-up")}>Create an account</button></>) : <>Have an account? <button type="button" className="text-button" onClick={() => go("sign-in")}>Sign in</button></>}
        {mode === "sign-in" && site.email && <> <button type="button" className="text-button" onClick={() => go("forgot")}>Forgot your password?</button></>}
      </p>
    </div>
  );
}

/** Where the link in the reset email leads. */
export function NewPassword() {
  const token = new URLSearchParams(location.search).get("token");
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState(token ? "" : "That link has expired. Ask for a new one.");
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    try { await call("POST", "/auth/reset-password", { token, newPassword: password }); setDone(true); } catch (err) { setProblem(explain(err)); }
  }
  return (
    <main className="middle">
      <div className="auth">
        <h1>Choose a new password</h1>
        {done ? <p role="status">Done. <a href="/">Sign in with it</a>.</p> : (
          <form onSubmit={submit}>
            <label htmlFor="password">New password</label>
            <input id="password" type="password" required minLength={10} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            {problem && <p role="alert" className="problem">{problem}</p>}
            <button className="primary" disabled={!token}>Save it</button>
          </form>
        )}
      </div>
    </main>
  );
}
