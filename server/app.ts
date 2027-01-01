import { createHash } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { streamSSE } from "hono/streaming";
import { z } from "zod";
import { readActivity } from "../src/lib/activity";
import { BIN_SLUGS, type Bin } from "../src/lib/bins";
import { guessKind } from "../src/lib/kinds";
import { fromText, parseDate, type Item } from "../src/lib/item";
import type { Auth } from "./auth";
import type { Config } from "./config";
import { identify, thumbnail } from "./content";
import { inTransaction, signal, type Db } from "./db";
import { COLUMNS, fileKey, insertItem, itemsOf, newId, toData, toItem, type Row } from "./items";
import type { Live } from "./live";
import type { Sorter } from "./sorter";
import type { Storage } from "./storage";

const MAX_FILE = 32 * 1024 * 1024;
const MAX_ITEMS = 20_000;

export interface AppDeps { config: Config; db: Db; auth: Auth; storage: Storage; sorter: Sorter; live: Live }
type Env = { Variables: { userId: string } };

const Id = z.string().max(64);
const Edit = z.object({
  title: z.string().trim().min(1).max(200), category: z.enum(BIN_SLUGS as [Bin, ...Bin[]]), note: z.string().max(50_000),
  eventDate: z.string().nullable().refine((d) => d === null || parseDate(d) !== null), isPrivate: z.boolean(),
}).partial().strict();

export function makeApp({ config, db, auth, storage, sorter, live }: AppDeps) {
  const app = new Hono<Env>();

  const secure = secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"], imgSrc: ["'self'", "data:", "blob:"], mediaSrc: ["'self'", "blob:"], styleSrc: ["'self'", "'unsafe-inline'"],
      workerSrc: ["'self'", "blob:"], objectSrc: ["'none'"], baseUri: ["'self'"], frameAncestors: ["'none'"], formAction: ["'self'"],
    },
    strictTransportSecurity: config.url.startsWith("https://") ? "max-age=31536000" : false,
    crossOriginOpenerPolicy: "same-origin",
    referrerPolicy: "same-origin",
  });
  // People's files carry a stricter policy of their own, which this would replace
  app.use((c, next) => (c.req.path.startsWith("/api/files/") ? next() : secure(c, next)));

  app.get("/healthz", async (c) => { await db.query("SELECT 1"); return c.text("ok"); });
  app.get("/api/config", (c) => c.json({
    google: config.google !== null, email: config.email !== null, signups: config.signups,
    pushKey: config.push?.publicKey ?? null, operator: config.operator, contactEmail: config.contactEmail, sortsPerMonth: config.limits.sortsPerMonth,
  }));
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  const api = new Hono<Env>();
  api.use(async (c, next) => {
    // Cookies travel by themselves, so a change must come from our own pages
    const origin = c.req.header("origin");
    if (c.req.method !== "GET" && origin && origin !== config.url) return c.json({ error: "origin" }, 403);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "signed-out" }, 401);
    c.set("userId", session.user.id);
    c.header("cache-control", "no-store");
    await next();
  });
  api.use(bodyLimit({ maxSize: MAX_FILE + 2 * 1024 * 1024, onError: (c) => c.json({ error: "too-large" }, 413) }));
  const body = async <T,>(req: Request, schema: z.ZodType<T>): Promise<T | null> => schema.safeParse(await req.json().catch(() => null)).data ?? null;

  api.get("/me", async (c) => {
    const id = c.get("userId");
    const { rows: [r] } = await db.query<{ email: string; name: string; sorts: number; bytes: string }>(
      `SELECT email, name, coalesce((SELECT sorts FROM usage_by_person WHERE user_id = u.id AND month = date_trunc('month', now())::date), 0) AS sorts,
       (SELECT coalesce(sum(size_bytes), 0) FROM items WHERE user_id = u.id AND deleted_at IS NULL) AS bytes FROM "user" u WHERE id = $1`, [id]);
    return c.json({ id, email: r!.email, sorts: r!.sorts, sortsPerMonth: config.limits.sortsPerMonth, bytes: Number(r!.bytes), storageBytes: config.limits.storageBytes });
  });

  api.get("/items", async (c) => c.json({ items: await itemsOf(db, c.get("userId")) }));

  /* ---------- Adding. A batch groups what was added together, so it is reported together. ---------- */

  api.post("/batches", async (c) => {
    const id = newId();
    await db.query("INSERT INTO batches (id, user_id, open) VALUES ($1, $2, true)", [id, c.get("userId")]);
    return c.json({ id });
  });
  api.post("/batches/:id/close", async (c) => {
    const { rowCount } = await db.query("UPDATE batches SET open = false WHERE id = $1 AND user_id = $2", [c.req.param("id"), c.get("userId")]);
    if (rowCount) await sorter.report(c.req.param("id"));
    return c.body(null, 204);
  });
  /** The batch, if it is this person's and still open. */
  const openBatch = async (id: unknown, userId: string): Promise<string | null> => {
    if (typeof id !== "string") return null;
    const { rows } = await db.query<{ id: string }>("UPDATE batches SET touched_at = now() WHERE id = $1 AND user_id = $2 AND open RETURNING id", [id, userId]);
    return rows[0]?.id ?? null;
  };
  const room = async (userId: string, size: number): Promise<boolean> => {
    const { rows: [r] } = await db.query<{ n: number; bytes: string }>("SELECT count(*)::int AS n, coalesce(sum(size_bytes), 0) AS bytes FROM items WHERE user_id = $1 AND deleted_at IS NULL", [userId]);
    return r!.n < MAX_ITEMS && Number(r!.bytes) + size <= config.limits.storageBytes;
  };

  api.post("/items", async (c) => {
    const userId = c.get("userId");
    const input = await body(c.req.raw, z.object({ text: z.string().trim().min(1).max(50_000) }));
    if (!input) return c.json({ error: "invalid" }, 400);
    if (!(await room(userId, 0))) return c.json({ error: "full" }, 409);
    const batch = newId();
    await db.query("INSERT INTO batches (id, user_id, open) VALUES ($1, $2, false)", [batch, userId]);
    const item = (await insertItem(db, userId, newId(), fromText(input.text), { batchId: batch }))!;
    await signal(db, { user: userId, type: "items", ids: [item.id] });
    sorter.nudge();
    return c.json({ item }, 201);
  });

  api.post("/files", async (c) => {
    const userId = c.get("userId");
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, string | File>);
    const file = form.file;
    if (!(file instanceof File) || file.size === 0) return c.json({ error: "invalid" }, 400);
    if (file.size > MAX_FILE) return c.json({ error: "too-large" }, 413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const name = file.name.slice(0, 255);
    const type = await identify(bytes, name);
    if (!type) return c.json({ error: "unsupported" }, 415);
    const hash = createHash("sha256").update(bytes).digest("hex");
    const { rowCount: twin } = await db.query("SELECT 1 FROM items WHERE user_id = $1 AND hash = $2 AND deleted_at IS NULL", [userId, hash]);
    if (twin) return c.json({ error: "duplicate" }, 409);
    if (!(await room(userId, bytes.length))) return c.json({ error: "full" }, 409);

    const id = newId();
    const original = fileKey(userId, id, "original");
    const thumbKey = fileKey(userId, id, "thumb");
    // Listed for removal first, and struck off once the item exists, so nothing is ever orphaned
    await db.query("INSERT INTO files_to_delete (key, after) VALUES ($1, now() + interval '1 hour'), ($2, now() + interval '1 hour')", [original, thumbKey]);
    await storage.put(original, bytes, type);
    let thumb = await thumbnail(bytes, type).catch(() => null);
    // The browser draws PDFs better than we can here, and sends a picture along
    if (!thumb && form.thumb instanceof File && form.thumb.size < 2_000_000) thumb = await thumbnail(new Uint8Array(await form.thumb.arrayBuffer()), "image/jpeg").catch(() => null);
    if (thumb) await storage.put(thumbKey, thumb, "image/jpeg");

    const item = await inTransaction(db, async (tx) => {
      const made = await insertItem(tx, userId, id, {
        kind: guessKind({ name, type }), title: name.replace(/\.[^.]+$/, "") || "Untitled", fileName: name, contentType: type, assetId: id, thumbId: thumb ? `${id}/thumb` : null,
      }, { batchId: await openBatch(form.batch, userId), hash, size: bytes.length + (thumb?.length ?? 0) });
      if (made) await tx.query("DELETE FROM files_to_delete WHERE key = ANY($1)", [[original, thumbKey]]);
      return made;
    });
    if (!item) return c.json({ error: "duplicate" }, 409); // the same file, twice at once
    await signal(db, { user: userId, type: "items", ids: [id] });
    sorter.nudge();
    return c.json({ item }, 201);
  });

  /* ---------- Changing ---------- */

  api.post("/items/sort", async (c) => {
    const input = await body(c.req.raw, z.object({ ids: z.array(Id).min(1).max(MAX_ITEMS) }));
    if (!input) return c.json({ error: "invalid" }, 400);
    return c.json({ ids: await sorter.again(c.get("userId"), input.ids) });
  });

  api.patch("/items/:id", async (c) => {
    const userId = c.get("userId");
    const edit = await body(c.req.raw, Edit);
    if (!edit || Object.keys(edit).length === 0) return c.json({ error: "invalid" }, 400);
    const id = c.req.param("id");
    const item = await inTransaction(db, async (tx) => {
      const { rows: [row] } = await tx.query<Row>(`SELECT ${COLUMNS} FROM items WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL FOR UPDATE`, [id, userId]);
      if (!row) return null;
      const before = toItem(row);
      const change: Partial<Item> = { ...edit, locked: [...new Set([...before.locked, ...Object.keys(edit)])] };
      // Choosing a Bin by hand settles it, even if sorting had given up
      const settles = "category" in edit && row.status === "failed";
      if ("category" in edit) change.userSorted = true;
      if (settles) change.sortedAt = Date.now();
      const { rows: [after] } = await tx.query<Row>(
        `UPDATE items SET data = data || $2::jsonb, status = CASE WHEN $3 THEN 'organized' ELSE status END, failure = CASE WHEN $3 THEN NULL ELSE failure END WHERE id = $1 RETURNING ${COLUMNS}`,
        [id, toData(change), settles]);
      return toItem(after!);
    });
    if (!item) return c.json({ error: "missing" }, 404);
    await signal(db, { user: userId, type: "items", ids: [id] });
    return c.json({ item });
  });

  api.delete("/items/:id", async (c) => {
    const { rows } = await db.query<{ batch_id: string | null }>("UPDATE items SET deleted_at = now() WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL RETURNING batch_id", [c.req.param("id"), c.get("userId")]);
    if (!rows[0]) return c.json({ error: "missing" }, 404);
    await signal(db, { user: c.get("userId"), type: "items", ids: [c.req.param("id")] });
    if (rows[0].batch_id) await sorter.report(rows[0].batch_id); // it may have been the last one waited for
    return c.body(null, 204);
  });
  api.post("/items/:id/restore", async (c) => {
    const { rowCount } = await db.query("UPDATE items SET deleted_at = NULL WHERE id = $1 AND user_id = $2 AND deleted_at IS NOT NULL", [c.req.param("id"), c.get("userId")]).catch((e: { code?: string }) => {
      if (e.code === "23505") return { rowCount: 0 }; // added again since
      throw e;
    });
    if (!rowCount) return c.json({ error: "missing" }, 404);
    await signal(db, { user: c.get("userId"), type: "items", ids: [c.req.param("id")] });
    return c.body(null, 204);
  });

  /* ---------- Files ---------- */

  const serve = async (userId: string, id: string, which: "original" | "thumb", download: boolean) => {
    const { rows: [row] } = await db.query<Row>(`SELECT ${COLUMNS} FROM items WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`, [id, userId]);
    const bytes = row && (await storage.get(fileKey(userId, id, which)));
    if (!bytes) return new Response("Not found", { status: 404 });
    const item = toItem(row);
    const type = which === "thumb" ? "image/jpeg" : (item.contentType ?? "application/octet-stream");
    const inline = !download && /^(image|video)\//.test(type);
    return new Response(bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        "content-type": type, "content-length": String(bytes.length), "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox", // someone's file never runs as part of the site
        "content-disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(item.fileName ?? item.title)}`,
        "cache-control": "private, max-age=31536000, immutable",
      },
    });
  };
  api.get("/files/:id", (c) => serve(c.get("userId"), c.req.param("id"), "original", c.req.query("download") === "1"));
  api.get("/files/:id/thumb", (c) => serve(c.get("userId"), c.req.param("id"), "thumb", false));

  /* ---------- What happened ---------- */

  const activityOf = async (userId: string, id?: string) => {
    const { rows } = await db.query<{ id: string; at: Date; seen: boolean; groups: unknown }>(
      `SELECT id, at, seen, groups FROM activity WHERE user_id = $1 ${id ? "AND id = $2" : ""} ORDER BY at DESC`, id ? [userId, id] : [userId]);
    return rows.map((r) => readActivity(r.id, { at: r.at.getTime(), seen: r.seen, groups: r.groups }));
  };
  api.get("/activity", async (c) => c.json({ activity: await activityOf(c.get("userId")) }));
  api.post("/activity/seen", async (c) => { await db.query("UPDATE activity SET seen = true WHERE user_id = $1 AND NOT seen", [c.get("userId")]); return c.body(null, 204); });

  api.get("/events", (c) => streamSSE(c, async (stream) => {
    const userId = c.get("userId");
    let chain: Promise<unknown> = Promise.resolve();
    const send = (event: string, data: unknown) => stream.writeSSE({ event, data: JSON.stringify(data) });
    const off = live.on(userId, (s) => {
      chain = chain.then(async () => {
        if (s.type === "items") {
          const items = await itemsOf(db, userId, s.ids);
          const gone = s.ids.filter((id) => !items.some((i) => i.id === id));
          await send("items", { items, gone });
        } else if (s.type === "sorted") {
          const [entry] = await activityOf(userId, s.activity);
          if (entry) await send("sorted", { activity: entry, items: await itemsOf(db, userId, entry.groups.flatMap((g) => g.itemIds)) });
        } else await send("trouble", { ids: s.ids, reason: s.reason });
      }).catch((e) => console.error("[events]", e));
    });
    const closed = new Promise<void>((done) => stream.onAbort(done));
    await send("hello", {});
    let open = true;
    void closed.then(() => { open = false; off(); });
    while (open) { await Promise.race([closed, stream.sleep(25_000)]); if (open) await send("still-here", {}); }
  }));

  const Subscription = z.object({ endpoint: z.url({ protocol: /^https$/ }).max(2000), keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(200) }) });
  api.post("/push", async (c) => {
    const s = await body(c.req.raw, Subscription);
    if (!s) return c.json({ error: "invalid" }, 400);
    await db.query("INSERT INTO push_subscriptions (endpoint, user_id, keys) VALUES ($1, $2, $3) ON CONFLICT (endpoint) DO UPDATE SET user_id = $2, keys = $3", [s.endpoint, c.get("userId"), s.keys]);
    return c.body(null, 204);
  });
  api.delete("/push", async (c) => {
    const s = await body(c.req.raw, z.object({ endpoint: z.string() }));
    if (s) await db.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2", [s.endpoint, c.get("userId")]);
    return c.body(null, 204);
  });

  app.route("/api", api);
  app.onError((e, c) => { console.error("[request]", c.req.method, c.req.path, e); return c.json({ error: "server" }, 500); });
  return app;
}
