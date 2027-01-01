// The built site on a real server and database, in a real browser.
// npm run build && npx tsx --env-file=.env.test tests/e2e.ts <pictures> [screenshots] [--real]
// --real asks the real Claude; otherwise replies are scripted.
import assert from "node:assert";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { generateVAPIDKeys } from "web-push";
import type { Ask } from "../server/ai";
import { reply, testServer } from "../server/testing";
import { askRealClaude } from "./real-claude";

const { chromium } = createRequire(import.meta.url)("playwright") as typeof import("playwright");
const real = process.argv.includes("--real");
const [dir, out] = process.argv.slice(2).filter((a) => a !== "--real");
const load = async (name: string, as = path.basename(name)) => ({ name: as, mimeType: "application/octet-stream", buffer: await readFile(path.join(dir!, name)) });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Page = import("playwright").Page;
type Server = Awaited<ReturnType<typeof testServer>>;

const browser = await chromium.launch({ channel: "chromium" }); // the full browser: the cut-down one refuses notifications
const errors: string[] = [];
async function site(port: number, ask: Ask, options: import("playwright").BrowserContextOptions, init?: () => void, change = {}) {
  const server = await testServer(ask, () => ({ port, url: `http://localhost:${port}`, contactEmail: "hello@example.com", operator: "Example", ...change }), "dist/site");
  const ctx = await browser.newContext(options);
  if (init) await ctx.addInitScript(init);
  const open = async () => {
    const p = await ctx.newPage();
    p.setDefaultTimeout(10_000);
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => { if (m.type() === "error" && !/401|415/.test(m.text())) errors.push(m.text()); });
    await p.goto(server.config.url);
    return p;
  };
  return { server, ctx, open, done: async () => { await ctx.close(); await server.stop(); } };
}
const snap = (p: Page, n: string, fullPage = false) => out ? p.screenshot({ path: `${out}/${n}.png`, fullPage }) : undefined;
const says = (p: Page, text: string | RegExp) => p.locator("[role=status]").filter({ hasText: text }).first().waitFor({ state: "attached" });
const signUp = async (p: Page, email: string) => {
  await p.fill("#email", email); await p.fill("#password", "correct horse"); await p.getByRole("button", { name: "Create my account" }).click();
  await p.getByRole("button", { name: "Let's add something" }).waitFor();
};
const add = async (p: Page, files: Awaited<ReturnType<typeof load>>[]) => { await p.getByRole("button", { name: /Add something|Let's add/ }).first().click(); await p.setInputFiles("#files", files); };
const rows = async (s: Server) => (await s.db.query("SELECT status, attempts, data FROM items WHERE deleted_at IS NULL ORDER BY created_at")).rows as { status: string; attempts: number; data: Record<string, unknown> }[];
const sorted = async (s: Server, n: number, seconds = 15) => { for (let i = 0; i < seconds * 10; i++) { const r = await rows(s); if (r.length === n && r.every((x) => x.status === "organized")) return r; await wait(100); } throw new Error("not sorted: " + JSON.stringify(await rows(s))); };
const noSideways = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth).then((n) => assert.equal(n, 0, "no sideways scroll"));
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

const scripted: Record<string, () => Promise<void>> = {
  async journey() {
    const s = await site(4801, async (q) => { await wait(q.attachment?.type === "application/pdf" ? 1500 : 300); return q.attachment?.type === "application/pdf" ? reply({ bin: "bills", title: "Plumber invoice", reason: "It's an invoice." }) : /Rental/.test(q.prompt) ? reply({ bin: "important-documents", title: "Rental agreement" }) : reply(); }, phone);
    const p = await s.open();
    await p.getByText("It gets sorted for you").waitFor(); await wait(300); await snap(p, "1-landing", true); await noSideways(p);
    await signUp(p, "a@example.com"); await wait(400); await snap(p, "2-empty");
    const maker = await browser.newPage(); await maker.setContent("<h1>INVOICE</h1><p>$180.00</p>"); const pdf = await maker.pdf();
    await add(p, [await load("img/dog1.jpg"), await load("lunch.heic"), await load("lease.docx"), { name: "invoice.pdf", mimeType: "application/pdf", buffer: pdf }, { name: "song.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3\x03") }]);
    await says(p, /song\.mp3.*can't keep that kind/);
    await says(p, /2 in Pets/); await wait(400); await snap(p, "3-sorted", true); await noSideways(p);
    const got = await rows(s.server);
    assert.deepEqual(got.map((r) => r.data.category).sort(), ["bills", "important-documents", "pets", "pets"]);
    assert(got.every((r) => r.data.contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || r.data.thumbId), "pictures for the grid, PDF and HEIC too");
    for (const img of await p.locator(".cover img").all()) assert(await img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0), "every picture shows");
    await p.getByRole("button", { name: "Dismiss", exact: true }).click();

    // Close the page at once: the server sorts on
    await add(p, [await load("img/car1.jpg")]);
    while ((await rows(s.server)).length < 5) await wait(20);
    await p.close(); await sorted(s.server, 5);
    const q = await s.open(); await q.getByRole("button", { name: /Recently sorted, \d new/ }).click(); await wait(300); await snap(q, "4-activity");
    await q.getByRole("button", { name: /Your pet photo was sorted into Pets/ }).first().click(); await q.locator("dialog #title").waitFor(); assert(q.url().endsWith("#bin-pets"));
    await q.selectOption("#bin", "things"); await q.getByText("You chose this Bin").waitFor();
    await q.getByRole("button", { name: "Sort again" }).click(); await wait(300); const again = await sorted(s.server, 5);
    assert.equal(again.filter((r) => r.data.category === "things").length, 1, "stays where it was put");
    await q.goBack(); await q.locator(".tile", { hasText: "Plumber invoice" }).click(); await q.getByRole("button", { name: "Take out" }).click();
    await q.getByRole("button", { name: "Undo" }).click(); await q.locator(".tile", { hasText: "Plumber invoice" }).waitFor();

    // A second device sees changes as they happen
    const two = await s.open(); await two.locator(".tile").first().waitFor();
    await q.getByRole("button", { name: "Add something" }).first().click(); await q.fill("#composer", "call the plumber"); await q.getByRole("button", { name: "Put it away" }).click();
    await two.waitForFunction(() => document.querySelectorAll(".tile").length === 6);

    await q.getByRole("button", { name: "Your account" }).click(); await q.getByText(/\d of 100/).waitFor(); await wait(200); await snap(q, "5-account");
    await q.getByRole("button", { name: "Delete my account" }).click(); await q.fill("#confirm-password", "correct horse"); await q.getByRole("button", { name: "Delete everything" }).click();
    await q.getByText("It gets sorted for you").waitFor();
    assert.equal((await s.server.db.query('SELECT count(*)::int n FROM "user"')).rows[0].n, 0);
    await s.done();
  },

  async desktop() {
    const init = () => { const w = window as any; w.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Downloads", { create: true }); };
    const s = await site(4802, async () => reply(), { viewport: { width: 1200, height: 850 }, permissions: ["notifications"] }, init, { push: generateVAPIDKeys() });
    const p = await s.open(); await wait(300); await snap(p, "6-landing-wide", true); await signUp(p, "b@example.com");
    const drop = (name: string, b64: string) => p.evaluate(async ([name, b64]) => {
      const d = await (await navigator.storage.getDirectory()).getDirectoryHandle("Downloads", { create: true });
      const w = await (await d.getFileHandle(name!, { create: true })).createWritable(); await w.write(Uint8Array.from(atob(b64!), (c) => c.charCodeAt(0))); await w.close();
    }, [name, b64]);
    await drop("old.jpg", (await load("img/car0.jpg")).buffer.toString("base64")); await wait(5200);
    await p.getByRole("button", { name: "Let's add something" }).click(); await p.getByRole("button", { name: "Pick up files from this computer by itself" }).click();
    await p.getByRole("button", { name: "Choose a folder" }).click(); await p.getByText("1 file I can add").waitFor(); await snap(p, "7-folder");
    await p.getByRole("button", { name: "Only new ones from now on" }).click(); await p.getByRole("button", { name: "Stop" }).waitFor(); await p.getByRole("button", { name: "Close" }).click();
    await drop("new.jpg", (await load("img/dog1.jpg")).buffer.toString("base64")); await wait(5200);
    await p.reload(); await sorted(s.server, 1); // picked up with nobody clicking
    assert.equal((await rows(s.server))[0]!.data.fileName, "new.jpg");
    await p.getByText("Picking up new files from Downloads").waitFor(); await wait(300); await snap(p, "8-desktop");

    // A notification from the server while the page is in the background
    const cdp = await s.ctx.newCDPSession(p); await cdp.send("ServiceWorker.enable" as never);
    const id = await new Promise<string>((ok) => { cdp.on("ServiceWorker.workerRegistrationUpdated" as never, (e: any) => e.registrations[0] && ok(e.registrations[0].registrationId)); void cdp.send("ServiceWorker.enable" as never); });
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.goto("about:blank"); // no page of ours is open
    await cdp.send("ServiceWorker.deliverPushMessage" as never, { origin: s.server.config.url, registrationId: id, data: JSON.stringify({ body: "Your pet photo was sorted into Pets.", path: "/#bin-pets" }) } as never);
    await wait(700); await p.goto(s.server.config.url);
    assert.equal(await p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications())[0]?.body), "Your pet photo was sorted into Pets.");

    // The phone's share menu
    await p.evaluate(() => { const f = document.createElement("form"); f.method = "POST"; f.action = "/share"; f.enctype = "multipart/form-data"; const i = Object.assign(document.createElement("input"), { name: "text", value: "https://example.com/lamp a nice lamp" }); f.append(i); document.body.append(f); f.submit(); });
    await sorted(s.server, 2); assert((await rows(s.server)).some((r) => r.data.url === "https://example.com/lamp"), "shared link arrived");
    await p.getByRole("button", { name: "Your account" }).click(); await p.getByRole("button", { name: "Sign out" }).click(); await p.getByText("It gets sorted for you").waitFor();
    await p.getByRole("button", { name: "Sign in" }).first().click(); await p.fill("#email", "b@example.com"); await p.fill("#password", "not this one"); await p.locator("form button.primary").click(); await p.getByText("don't match").waitFor();
    await p.fill("#password", "correct horse"); await p.locator("form button.primary").click(); await p.locator(".tile").first().waitFor();
    for (const path of ["/privacy", "/terms"]) { await p.goto(s.server.config.url + path); await p.getByText("hello@example.com").first().waitFor(); }
    for (const width of [320, 768]) { await p.setViewportSize({ width, height: 800 }); await p.goto(s.server.config.url); await p.locator(".tile").first().waitFor(); await noSideways(p); }
    await s.done();
  },

  async limits() {
    const s = await site(4803, async () => reply(), phone, undefined, { limits: { sortsPerMonth: 1, sortsPerDay: 100, storageBytes: 1e9 } });
    const p = await s.open(); await signUp(p, "c@example.com");
    await add(p, [await load("img/dog1.jpg"), await load("img/cat0.jpg")]);
    await p.getByText("You've used this month's sorting").waitFor(); await wait(1800); await snap(p, "9-limit");
    await p.locator(".tile", { hasText: "Waiting for next month" }).click(); await p.selectOption("#bin", "pets"); await p.getByText("You chose this Bin").waitFor();
    await s.done();
  },
};

const withClaude: typeof scripted = {
  async real() {
    const s = await site(4810, askRealClaude(), phone);
    const p = await s.open(); await signUp(p, "real@example.com");
    const want: Record<string, string[]> = { "1.jpg": ["selfies"], "2.jpg": ["group-photos", "friends"], "3.jpg": ["pets"], "4.heic": ["food"], "5.png": ["receipts"], "6.png": ["recipes"], "7.docx": ["important-documents"], "8.jpg": ["things"], "9.png": ["other-photos"] };
    const from = ["img/selfie1.jpg", "img/social_group1.jpg", "img/dog1.jpg", "lunch.heic", "img/shot_receipt.png", "img/shot_recipe.png", "lease.docx", "img/car1.jpg", "img/blank.png"];
    await add(p, await Promise.all(from.map((f, i) => load(f, Object.keys(want)[i]!))));
    while ((await rows(s.server)).length < 9) await wait(50);
    await p.close(); // nobody is watching
    for (const r of await sorted(s.server, 9, 90)) { const d = r.data; console.log(`     ${d.fileName} -> ${d.category} (${d.confidence}) ${d.title}`); assert(want[d.fileName as string]!.includes(d.category as string), `${d.fileName} went to ${d.category}`); }
    const q = await s.open(); await q.locator(".tile").first().waitFor(); await wait(800); await snap(q, "10-real", true);
    const u = (await s.server.db.query("SELECT * FROM usage_by_day")).rows[0]; console.log("     usage:", JSON.stringify(u));
    await s.done();
  },
};

const jobs = Object.entries(real ? withClaude : scripted);
await Promise.all(jobs.map(([name, job]) => job().then(() => console.log("ok   " + name), (e) => { console.log("FAIL " + name + "\n", e); process.exitCode = 1; })));
if (errors.length > 0) { console.log("page errors:", errors); process.exitCode = 1; }
await browser.close();
process.exit();
