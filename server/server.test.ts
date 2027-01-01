import { readdir } from "node:fs/promises";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import { AiTrouble } from "./ai";
import { reply, testServer } from "./testing";

const open: { stop: () => Promise<void> }[] = [];
const server = async (...a: Parameters<typeof testServer>) => { const s = await testServer(...a); open.push(s); return s; };
afterAll(() => Promise.all(open.map((s) => s.stop())));

const picture = (color: string) => sharp({ create: { width: 800, height: 600, channels: 3, background: color } }).png().toBuffer();
const files = async (dir: string) => (await readdir(dir, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).length;

describe("adding and sorting", () => {
  it("keeps the original, sorts it by itself and reports the batch once", async () => {
    const s = await server(async () => reply());
    const p = await s.person();
    const red = await picture("red");
    const { id } = (await (await p.call("POST", "/batches")).json()) as { id: string };
    expect((await p.upload(red, "IMG_1.png", id)).status).toBe(201);
    expect((await p.upload(await picture("blue"), "IMG_2.png", id)).status).toBe(201);
    const [a] = await p.settled();
    expect(a).toMatchObject({ status: "organized", category: "pets", title: "Sleepy cat", kind: "photo", contentType: "image/png", confidence: 0.95 });
    expect(await activity(p)).toEqual([]); // not until the batch is closed
    await p.call("POST", `/batches/${id}/close`);
    await p.call("POST", `/batches/${id}/close`);
    expect((await activity(p)).map((x) => x.groups.map((g) => [g.bin, g.itemIds.length]))).toEqual([[["pets", 2]]]);

    const original = await p.call("GET", `/files/${(await p.items()).find((i) => i.fileName === "IMG_1.png")!.id}`);
    expect(Buffer.from(await original.arrayBuffer()).equals(red)).toBe(true);
    expect(original.headers.get("content-security-policy")).toContain("sandbox");
    const thumb = await p.call("GET", `/files/${a!.id}/thumb`);
    expect((await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).width).toBe(640);
  });

  it("recognizes files by their contents, and keeps the same one once", async () => {
    const s = await server(async () => reply());
    const p = await s.person();
    const red = await picture("red");
    expect((await p.upload("<script>alert(1)</script>", "cat.png")).status).toBe(415);
    expect((await p.upload("MZ\x90\0", "setup.exe")).status).toBe(415);
    const both = await Promise.all([p.upload(red, "a.png"), p.upload(red, "b.png")]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    await p.settled();
    expect(await files(s.config.dataDir)).toBe(4); // the loser's two are listed for removal
    await s.db.query("UPDATE files_to_delete SET after = now()");
    await s.server.sorter.tidy();
    expect(await files(s.config.dataDir)).toBe(2);
  });

  it("looks twice at something unclear, more carefully", async () => {
    const asked: boolean[] = [];
    const s = await server(async (q) => { asked.push(q.careful); return q.careful ? reply({ bin: "nature", photoType: "Nature" }) : reply({ bin: "other-photos", photoType: "Other" }); });
    const p = await s.person();
    await p.upload(await picture("green"), "x.png");
    expect((await p.settled())[0]!.category).toBe("nature");
    expect(asked).toEqual([false, true]);
  });

  it("carries on after the server dies mid-sort", async () => {
    let stuck = true;
    const s = await server(async () => { if (stuck) { stuck = false; await new Promise((r) => setTimeout(r, 300)); throw new AiTrouble("later", "cut off"); } return reply(); });
    const p = await s.person();
    await p.upload(await picture("red"), "x.png");
    await new Promise((r) => setTimeout(r, 100));
    await s.restart();
    await s.db.query("UPDATE items SET run_after = now(), lease_until = NULL");
    expect((await p.settled())[0]!.status).toBe("organized");
  });

  it("sorts each thing once, even with two servers", async () => {
    let n = 0;
    const s = await server(async () => { n++; await new Promise((r) => setTimeout(r, 20)); return reply(); });
    const { start } = await import("./start");
    const second = await start({ ...s.config }, { ask: async () => { n++; return reply(); } });
    const p = await s.person();
    await Promise.all(Array.from({ length: 12 }, (_, i) => p.call("POST", "/items", { text: `note ${i}` })));
    await p.settled();
    await second.stop();
    expect(n).toBe(12);
  });
});

describe("trouble", () => {
  it("tries passing trouble again by itself, then gives up without losing anything", async () => {
    let n = 0;
    const s = await server(async () => { n++; throw new AiTrouble("later", "overloaded"); });
    const p = await s.person();
    await p.upload(await picture("red"), "x.png");
    for (let i = 0; i < 4; i++) { await new Promise((r) => setTimeout(r, 200)); await s.db.query("UPDATE items SET run_after = now() WHERE status = 'processing'"); s.server.sorter.nudge(); }
    const [item] = await p.settled();
    expect(item).toMatchObject({ status: "failed", failure: "busy" });
    expect(n).toBe(4);
    expect((await p.call("GET", `/files/${item!.id}`)).status).toBe(200);
    expect(((await (await p.call("GET", "/me")).json()) as { sorts: number }).sorts).toBe(0); // failures don't count
  });

  it("stops at the monthly limit, and picks up again the next month", async () => {
    const s = await server(async () => reply(), (c) => ({ limits: { ...c.limits, sortsPerMonth: 2 } }));
    const p = await s.person(), other = await s.person();
    for (const t of ["a", "b", "c"]) await p.call("POST", "/items", { text: t });
    const items = await p.settled();
    expect(items.map((i) => i.status).sort()).toEqual(["failed", "organized", "organized"]);
    expect(items.find((i) => i.status === "failed")!.failure).toBe("limit");
    await other.call("POST", "/items", { text: "mine" });
    expect((await other.settled())[0]!.status).toBe("organized"); // someone else's limit is their own
    await s.db.query("UPDATE items SET run_after = now() WHERE failure = 'limit'; UPDATE usage_by_person SET month = month - interval '1 month'");
    await s.server.sorter.tidy();
    expect((await p.settled()).every((i) => i.status === "organized")).toBe(true);
  });

  it("holds the daily cap for everyone together", async () => {
    let n = 0;
    const s = await server(async () => { n++; return reply(); }, (c) => ({ limits: { ...c.limits, sortsPerDay: 3 } }));
    const people = await Promise.all([s.person(), s.person()]);
    await Promise.all(people.flatMap((p) => [1, 2, 3].map((i) => p.call("POST", "/items", { text: `n${i}` }))));
    await Promise.all(people.map((p) => p.settled()));
    expect(n).toBe(3);
  });

  it("refuses more than fits", async () => {
    const s = await server(async () => reply(), (c) => ({ limits: { ...c.limits, storageBytes: 1000 } }));
    const res = await (await s.person()).upload("x".repeat(2000), "big.txt");
    expect([res.status, await res.json()]).toEqual([409, { error: "full" }]);
  });
});

describe("the person decides", () => {
  it("never moves what they moved, even mid-sort or when sorted again", async () => {
    let release = () => {};
    const s = await server(async () => { await new Promise<void>((r) => { release = r; }); return reply({ title: "From Claude" }); });
    const p = await s.person();
    await p.call("POST", "/items", { text: "hello" });
    const [item] = await p.items();
    await new Promise((r) => setTimeout(r, 150));
    expect((await p.call("PATCH", `/items/${item!.id}`, { category: "gifts", title: "Mine" })).status).toBe(200);
    release();
    expect((await p.settled())[0]).toMatchObject({ category: "gifts", title: "Mine", userSorted: true, status: "organized", reason: "A cat is napping." });
    await p.call("POST", "/items/sort", { ids: [item!.id] });
    await new Promise((r) => setTimeout(r, 150));
    release();
    expect((await p.settled())[0]!.category).toBe("gifts");
    expect((await p.call("PATCH", `/items/${item!.id}`, { category: "nonsense" })).status).toBe(400);
    expect((await p.call("PATCH", `/items/${item!.id}`, { userSorted: false })).status).toBe(400);
  });

  it("takes things out, puts them back, and finally deletes the files", async () => {
    const s = await server(async () => reply());
    const p = await s.person();
    await p.upload(await picture("red"), "x.png");
    const [item] = await p.settled();
    await p.call("DELETE", `/items/${item!.id}`);
    expect(await p.items()).toEqual([]);
    expect((await p.call("GET", `/files/${item!.id}`)).status).toBe(404);
    expect((await p.call("POST", `/items/${item!.id}/restore`)).status).toBe(204);
    expect((await p.items()).length).toBe(1);
    await p.call("DELETE", `/items/${item!.id}`);
    await s.db.query("UPDATE items SET deleted_at = now() - interval '1 hour'");
    await s.server.sorter.tidy();
    expect(await files(s.config.dataDir)).toBe(0);
  });
});

describe("accounts", () => {
  it("keeps people apart", async () => {
    const s = await server(async () => reply());
    const a = await s.person(), b = await s.person();
    await a.upload(await picture("red"), "x.png");
    const [item] = await a.settled();
    const { id: batch } = (await (await a.call("POST", "/batches")).json()) as { id: string };
    expect(await b.items()).toEqual([]);
    const tries: [string, string, unknown?][] = [["GET", `/files/${item!.id}`], ["GET", `/files/${item!.id}/thumb`], ["PATCH", `/items/${item!.id}`, { title: "hacked" }], ["DELETE", `/items/${item!.id}`], ["POST", `/items/${item!.id}/restore`]];
    for (const [method, path, body] of tries) expect((await b.call(method, path, body)).status, `${method} ${path}`).toBe(404);
    expect(await (await b.call("POST", "/items/sort", { ids: [item!.id] })).json()).toEqual({ ids: [] });
    await b.call("POST", `/batches/${batch}/close`);
    expect((await s.db.query("SELECT open FROM batches WHERE id = $1", [batch])).rows[0].open).toBe(true);
    expect((await a.items())[0]!.title).toBe("Sleepy cat");
    a.forgetCookie();
    for (const path of ["/items", "/me", "/activity", "/events", `/files/${item!.id}`]) expect((await a.call("GET", path)).status).toBe(401);
  });

  it("refuses changes sent from another site", async () => {
    const s = await server(async () => reply());
    const p = await s.person();
    expect((await p.call("POST", "/items", { text: "x" }, { origin: "https://evil.example" })).status).toBe(403);
  });

  it("asks for a confirmed email when email is set up, and resets passwords", async () => {
    const s = await server(async () => reply(), () => ({ email: { key: "k", from: "f" } }));
    const p = await s.person();
    expect((await p.call("GET", "/items")).status).toBe(401);
    const confirm = new URL(s.mail[0]!.url);
    await p.call("GET", confirm.pathname.replace(/^\/api/, "") + confirm.search);
    expect((await p.call("GET", "/items")).status).toBe(200);
    await p.call("POST", "/auth/request-password-reset", { email: p.email, redirectTo: "/reset-password" });
    await expect.poll(() => s.mail.length).toBe(2);
    const reset = new URL(s.mail[1]!.url);
    const to = (await p.call("GET", reset.pathname.replace(/^\/api/, "") + reset.search)).headers.get("location")!;
    expect(to).toContain("/reset-password?token=");
    const token = new URL(to, s.config.url).searchParams.get("token");
    expect((await p.call("POST", "/auth/reset-password", { token, newPassword: "a brand new one" })).status).toBe(200);
    p.forgetCookie();
    expect((await p.call("POST", "/auth/sign-in/email", { email: p.email, password: "correct horse" })).status).toBe(401);
    expect((await p.call("POST", "/auth/sign-in/email", { email: p.email, password: "a brand new one" })).status).toBe(200);
  });

  it("deletes everything with the account", async () => {
    const s = await server(async () => reply());
    const p = await s.person(), other = await s.person();
    await p.upload(await picture("red"), "x.png");
    await other.upload(await picture("red"), "x.png");
    await p.settled(); await other.settled();
    expect((await p.call("POST", "/auth/delete-user", { password: "wrong one here" })).status).toBe(400);
    expect((await p.call("POST", "/auth/delete-user", { password: "correct horse" })).status).toBe(200);
    await s.server.sorter.tidy();
    expect(await files(s.config.dataDir)).toBe(2); // the other person's
    for (const t of ["items", "usage_by_person"]) expect((await s.db.query(`SELECT count(DISTINCT user_id)::int AS n FROM ${t}`)).rows[0].n, t).toBe(1);
    expect((await p.call("GET", "/me")).status).toBe(401);
  });
});

async function activity(p: { call: (m: string, path: string) => Promise<Response> }) {
  return ((await (await p.call("GET", "/activity")).json()) as { activity: { groups: { bin: string; itemIds: string[] }[] }[] }).activity;
}
