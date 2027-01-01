import { useCallback, useEffect, useState } from "react";
import { ApiError, call, type Me, type SiteConfig } from "../../lib/api";
import { setPushKey } from "../../lib/notify";
import { BasketProvider, BigBasket } from "../basket";
import { App } from "../drawer/app";
import { NewPassword } from "./auth-form";
import { Landing } from "./landing";
import { Privacy, Terms } from "./legal";

export function Root() {
  const [site, setSite] = useState<SiteConfig | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "offline" | "ready">("loading");

  const load = useCallback(async () => {
    try {
      const config = await call<SiteConfig>("GET", "/config");
      setPushKey(config.pushKey);
      setSite(config);
      setUserId(await call<Me>("GET", "/me").then((m) => m.id, (e: unknown) => { if (e instanceof ApiError && e.status === 401) return null; throw e; }));
      setState("ready");
    } catch { setState("offline"); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const onSignedOut = useCallback(() => setUserId(null), []);

  if (!site || state !== "ready")
    return (
      <main className="middle"><BigBasket className="big-basket" />
        {state === "offline" ? <><p role="alert">I can't reach Your Basket right now.</p><button type="button" className="primary" onClick={() => { setState("loading"); void load(); }}>Try again</button></> : <p role="status">Opening…</p>}
      </main>
    );
  switch (location.pathname) {
    case "/privacy": return <Privacy site={site} />;
    case "/terms": return <Terms site={site} />;
    case "/reset-password": return <NewPassword />;
  }
  // Keyed by person, so nothing of one account is ever left on screen for the next
  return userId ? <BasketProvider key={userId}><App userId={userId} site={site} onSignedOut={onSignedOut} /></BasketProvider> : <Landing site={site} onSignedIn={() => void load()} />;
}
