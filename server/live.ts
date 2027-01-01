import pg from "pg";
import { CHANNEL, type Signal } from "./db";

type Listener = (s: Signal) => void;

/** Carries database signals to whoever is connected to this process. Reconnects by itself. */
export function makeLive(databaseUrl: string) {
  const listeners = new Map<string, Set<Listener>>();
  let client: pg.Client | null = null;
  let stopped = false;

  async function connect(): Promise<void> {
    if (stopped) return;
    const c = new pg.Client({ connectionString: databaseUrl });
    let retried = false;
    const retry = () => {
      if (retried) return;
      retried = true;
      c.end().catch(() => {});
      setTimeout(() => void connect(), 2_000);
    };
    c.on("error", retry);
    c.on("end", retry);
    c.on("notification", (n) => {
      const s = JSON.parse(n.payload ?? "{}") as Signal;
      for (const f of listeners.get(s.user) ?? []) f(s);
    });
    try {
      await c.connect();
      await c.query(`LISTEN ${CHANNEL}`);
      client = c;
    } catch { retry(); }
  }

  return {
    start: connect,
    async stop() { stopped = true; await client?.end().catch(() => {}); },
    on(user: string, f: Listener): () => void {
      if (!listeners.has(user)) listeners.set(user, new Set());
      listeners.get(user)!.add(f);
      return () => { const set = listeners.get(user); set?.delete(f); if (set?.size === 0) listeners.delete(user); };
    },
  };
}
export type Live = ReturnType<typeof makeLive>;
