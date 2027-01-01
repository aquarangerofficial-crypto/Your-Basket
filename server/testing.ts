import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import type { Ask, Reply } from "./ai";
import { config as base, type Config } from "./config";
import { start } from "./start";

/** A Postgres server tests may create databases on. */
const SERVER = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/postgres";

export const reply = (r: Partial<Reply> = {}): Awaited<ReturnType<Ask>> => ({
  reply: { seen: "A cat", medium: "photo", photoType: "Pet", bin: "pets", secondBin: null, confidence: 0.95, reason: "A cat is napping.", title: "Sleepy cat", summary: "A cat.", details: [], tags: ["cat"], text: "", eventDate: null, private: false, ...r },
  usage: { input: 100, cached: 1000, output: 50 },
});

/** A whole server on a fresh database, with a scripted Claude. */
export async function testServer(ask: Ask | null, change: (c: Config) => Partial<Config> = () => ({}), site?: string) {
  const name = `test_${randomUUID().replace(/-/g, "")}`;
  const admin = new pg.Client({ connectionString: SERVER });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(SERVER);
  url.pathname = name;
  const config: Config = { ...base, port: 0, url: "http://localhost:5173", databaseUrl: url.href, dataDir: await mkdtemp(path.join(tmpdir(), "basket-")), s3: null, email: null, ...change(base) };
  const mail: { to: string; url: string }[] = [];
  const boot = () => start(config, { ask, send: async (to, _s, _t, link) => void mail.push({ to, url: link.url }), site: site ?? "nowhere" });
  let server = await boot();

  const person = async (email = `${randomUUID()}@example.com`) => {
    let cookie = "";
    const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
      const res = await fetch(`http://localhost:${server.port}/api${path}`, {
        method, redirect: "manual",
        headers: { origin: config.url, ...(cookie && { cookie }), ...(body !== undefined && !(body instanceof FormData) && { "content-type": "application/json" }), ...headers },
        body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
      });
      const set = res.headers.getSetCookie().map((c) => c.split(";")[0]!).filter((c) => !c.endsWith("="));
      if (set.length > 0) cookie = set.join("; ");
      return res;
    };
    const signedUp = await call("POST", "/auth/sign-up/email", { email, password: "correct horse", name: "x" });
    const items = async (): Promise<import("../src/lib/item").Item[]> => ((await (await call("GET", "/items")).json()) as { items: [] }).items;
    return {
      email, call, signedUp, items,
      upload: (bytes: Uint8Array | string, fileName: string, batch?: string) => {
        const form = new FormData();
        form.set("file", new File([bytes as string], fileName));
        if (batch) form.set("batch", batch);
        return call("POST", "/files", form);
      },
      /** Waits until nothing is being sorted. */
      settled: async () => {
        for (let i = 0; i < 200; i++) {
          const all = await items();
          if (all.every((x) => x.status !== "processing")) return all;
          await new Promise((r) => setTimeout(r, 50));
        }
        throw new Error("never settled");
      },
      forgetCookie: () => { cookie = ""; },
    };
  };
  return {
    config, mail, person,
    get server() { return server; },
    get db() { return server.db; },
    restart: async () => { await server.stop(); server = await boot(); },
    stop: async () => { await server.stop(); await admin.query(`DROP DATABASE ${name}`); await admin.end(); },
  };
}
