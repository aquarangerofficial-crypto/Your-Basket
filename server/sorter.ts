import { randomUUID } from "node:crypto";
import { groupByBin, summary } from "../src/lib/activity";
import { isLastResort } from "../src/lib/bins";
import { UNSURE, keepEdits, toPatch, type Item } from "../src/lib/item";
import { itemPrompt } from "../src/lib/organize";
import { AiTrouble, type Answer, type Ask } from "./ai";
import type { Config } from "./config";
import { readForAi } from "./content";
import { inTransaction, signal, type Db } from "./db";
import { COLUMNS, fileKey, itemsOf, newId, toData, toItem, type Row } from "./items";
import type { Storage } from "./storage";

const LEASE = "6 minutes";
const MAX_TRIES = 4;
const ACTIVITY_KEPT = 40;

export interface SorterDeps {
  db: Db; storage: Storage; ask: Ask | null; config: Pick<Config, "ai" | "limits">;
  push: (userId: string, message: { body: string; path: string }) => Promise<void>;
}

/**
 * The queue is the items table: anything "processing" whose time has come.
 * A server that dies mid-item only loses its lease, and another picks it up.
 */
export function makeSorter({ db, storage, ask, config, push }: SorterDeps) {
  let stopping = false;
  let wake = () => {};
  const busy = new Set<Promise<void>>();

  /** The next item, taking turns between people so one big upload doesn't hold up everyone else. */
  async function claim(): Promise<Row | null> {
    const { rows } = await db.query<Row>(
      `UPDATE items SET lease = $1, lease_until = now() + interval '${LEASE}', attempts = attempts + 1
       WHERE id = (
         SELECT id FROM items i WHERE status = 'processing' AND deleted_at IS NULL AND run_after <= now() AND (lease_until IS NULL OR lease_until < now())
         ORDER BY (SELECT count(*) FROM items o WHERE o.user_id = i.user_id AND o.lease_until > now()), run_after
         FOR UPDATE SKIP LOCKED LIMIT 1
       ) RETURNING ${COLUMNS}`,
      [randomUUID()],
    );
    return rows[0] ?? null;
  }

  /** Counts the sort before it is paid for, so a rush can't slip past a limit. */
  async function spend(userId: string): Promise<"ok" | "person" | "everyone"> {
    return inTransaction(db, async (tx) => {
      const day = await tx.query(
        `INSERT INTO usage_by_day AS u (day, sorts) SELECT current_date, 1 WHERE $1 > 0
         ON CONFLICT (day) DO UPDATE SET sorts = u.sorts + 1 WHERE u.sorts < $1 RETURNING 1`, [config.limits.sortsPerDay]);
      if (day.rowCount === 0) return "everyone" as const;
      const mine = await tx.query(
        `INSERT INTO usage_by_person AS u (user_id, month, sorts) SELECT $1, date_trunc('month', now())::date, 1 WHERE $2 > 0
         ON CONFLICT (user_id, month) DO UPDATE SET sorts = u.sorts + 1 WHERE u.sorts < $2 RETURNING 1`, [userId, config.limits.sortsPerMonth]);
      if (mine.rowCount === 0) {
        await tx.query("UPDATE usage_by_day SET sorts = sorts - 1 WHERE day = current_date");
        return "person" as const;
      }
      return "ok" as const;
    });
  }
  const giveBack = (userId: string) =>
    db.query("UPDATE usage_by_person SET sorts = greatest(0, sorts - 1) WHERE user_id = $1 AND month = date_trunc('month', now())::date", [userId]);
  const record = (u: Answer["usage"]) =>
    db.query("UPDATE usage_by_day SET input_tokens = input_tokens + $1, cached_tokens = cached_tokens + $2, output_tokens = output_tokens + $3 WHERE day = current_date", [u.input, u.cached, u.output]);

  async function look(item: Item, userId: string): Promise<Partial<Item>> {
    let content: Awaited<ReturnType<typeof readForAi>> = { text: "" };
    if (item.assetId) {
      const bytes = await storage.get(fileKey(userId, item.id, "original"));
      if (!bytes) throw new AiTrouble("unclear", "file missing");
      content = await readForAi(bytes, item.contentType ?? "");
    }
    const shown = { text: content.text, pictured: content.attachment !== undefined, pages: content.pages };
    const first = await ask!({ prompt: itemPrompt(item, shown), attachment: content.attachment, careful: false });
    await record(first.usage);
    const patch = toPatch(first.reply, item);
    if (item.userSorted || content.attachment?.type !== "image/jpeg" || (!isLastResort(patch.category!) && patch.confidence! >= UNSURE)) return patch;
    try {
      const again = await ask!({ prompt: itemPrompt(item, shown, { bin: patch.category!, seen: first.reply.seen }), attachment: content.attachment, careful: true });
      await record(again.usage);
      return toPatch(again.reply, item);
    } catch {
      return patch; // the first answer still stands
    }
  }

  async function fail(row: Row, failure: "unsure" | "busy" | "limit", again: string | null) {
    await db.query(
      `UPDATE items SET status = 'failed', failure = $3, lease = NULL, lease_until = NULL, run_after = ${again ?? "'infinity'"} WHERE id = $1 AND lease = $2`,
      [row.id, row.lease, failure]);
    await settled(row);
  }

  async function sortOne(row: Row): Promise<void> {
    const allowed = await spend(row.user_id);
    if (allowed === "person") return fail(row, "limit", "date_trunc('month', now()) + interval '1 month'");
    if (allowed === "everyone") return fail(row, "busy", "date_trunc('day', now()) + interval '1 day'");
    try {
      const patch = await look(toItem(row), row.user_id);
      await inTransaction(db, async (tx) => {
        // Read again under lock: the person may have renamed or moved it meanwhile
        const { rows } = await tx.query<Row>(`SELECT ${COLUMNS} FROM items WHERE id = $1 AND lease = $2 FOR UPDATE`, [row.id, row.lease]);
        if (!rows[0]) return;
        await tx.query(
          "UPDATE items SET status = 'organized', failure = NULL, lease = NULL, lease_until = NULL, data = data || $2::jsonb WHERE id = $1",
          [row.id, toData(keepEdits(patch, toItem(rows[0])))]);
      });
      await settled(row);
    } catch (e) {
      await giveBack(row.user_id);
      const kind = e instanceof AiTrouble ? e.kind : "unclear";
      console.error(`[sorting] ${row.id} try ${row.attempts}: ${kind}: ${e instanceof Error ? e.message : e}`);
      if (kind === "setup") return fail(row, "busy", "now() + interval '1 hour'");
      if (row.attempts < (kind === "later" ? MAX_TRIES : 2)) {
        await db.query("UPDATE items SET lease = NULL, lease_until = NULL, run_after = now() + $3 * interval '1 second' WHERE id = $1 AND lease = $2", [row.id, row.lease, 5 * 4 ** (row.attempts - 1)]);
        return;
      }
      return fail(row, kind === "later" ? "busy" : "unsure", kind === "later" ? "now() + interval '1 hour'" : null);
    }
  }

  async function settled(row: Row) {
    await signal(db, { user: row.user_id, type: "items", ids: [row.id] });
    if (row.batch_id) await report(row.batch_id);
  }

  /** Once everything added together has settled, says so: once, from what the database holds. */
  async function report(batchId: string): Promise<void> {
    const { rows: [batch] } = await db.query<{ user_id: string }>(
      `UPDATE batches SET reported = true WHERE id = $1 AND NOT open AND NOT reported
       AND NOT EXISTS (SELECT 1 FROM items WHERE batch_id = $1 AND status = 'processing' AND deleted_at IS NULL) RETURNING user_id`, [batchId]);
    if (!batch) return;
    const { rows } = await db.query<Row>(`SELECT ${COLUMNS} FROM items WHERE batch_id = $1 AND deleted_at IS NULL`, [batchId]);
    const done = rows.filter((r) => r.status === "organized").map(toItem);
    const left = rows.filter((r) => r.status === "failed");
    if (done.length > 0) {
      const groups = groupByBin(done);
      const id = newId();
      await db.query("INSERT INTO activity (id, user_id, groups) VALUES ($1, $2, $3)", [id, batch.user_id, JSON.stringify(groups)]);
      await db.query("DELETE FROM activity WHERE user_id = $1 AND id NOT IN (SELECT id FROM activity WHERE user_id = $1 ORDER BY at DESC LIMIT $2)", [batch.user_id, ACTIVITY_KEPT]);
      await signal(db, { user: batch.user_id, type: "sorted", activity: id });
      // Only kinds and Bins, never titles: this can show on a lock screen
      void push(batch.user_id, { body: summary(groups), path: groups.length === 1 ? `/#bin-${groups[0]!.bin}` : "/" }).catch((e) => console.error("[push]", e));
    }
    if (left.length > 0) await signal(db, { user: batch.user_id, type: "trouble", ids: left.map((r) => r.id), reason: left.find((r) => r.failure !== "unsure")?.failure ?? "unsure" });
  }

  /** Housekeeping that must happen even if nobody is looking. */
  async function tidy(): Promise<void> {
    // Uploads cut short, for example by a closed tab
    const { rows: stale } = await db.query<{ id: string }>("UPDATE batches SET open = false WHERE open AND touched_at < now() - interval '2 minutes' RETURNING id");
    for (const b of stale) await report(b.id);
    // Waited out a limit or an outage: back in line, together per person
    const { rows: ready } = await db.query<{ user_id: string }>("SELECT DISTINCT user_id FROM items WHERE status = 'failed' AND failure IN ('busy', 'limit') AND run_after <= now() AND deleted_at IS NULL");
    for (const { user_id } of ready) await requeue(user_id, "failure IN ('busy', 'limit') AND run_after <= now()", []);
    // Things taken out, once undo is long gone
    const { rows: gone } = await db.query<{ id: string; user_id: string }>("DELETE FROM items WHERE deleted_at < now() - interval '10 minutes' RETURNING id, user_id");
    for (const g of gone) await db.query("INSERT INTO files_to_delete (key) VALUES ($1), ($2) ON CONFLICT DO NOTHING", [fileKey(g.user_id, g.id, "original"), fileKey(g.user_id, g.id, "thumb")]);
    const { rows: files } = await db.query<{ key: string }>("SELECT key FROM files_to_delete WHERE after <= now() LIMIT 500");
    for (const { key } of files) {
      await storage.delete(key);
      await db.query("DELETE FROM files_to_delete WHERE key = $1", [key]);
    }
    await db.query("DELETE FROM batches b WHERE reported AND touched_at < now() - interval '7 days' AND NOT EXISTS (SELECT 1 FROM items WHERE batch_id = b.id AND status = 'processing')");
  }

  async function requeue(userId: string, where: string, params: unknown[]): Promise<string[]> {
    const batch = newId();
    return inTransaction(db, async (tx) => {
      await tx.query("INSERT INTO batches (id, user_id, open) VALUES ($1, $2, false)", [batch, userId]);
      const { rows } = await tx.query<{ id: string }>(
        `UPDATE items SET status = 'processing', failure = NULL, attempts = 0, run_after = now(), batch_id = $2
         WHERE user_id = $1 AND status <> 'processing' AND deleted_at IS NULL AND ${where} RETURNING id`, [userId, batch, ...params]);
      const ids = rows.map((r) => r.id);
      if (ids.length > 0) await signal(tx, { user: userId, type: "items", ids });
      return ids;
    }).then((ids) => { nudge(); return ids; });
  }

  const nudge = () => wake();

  async function loop(): Promise<void> {
    while (!stopping) {
      let row: Row | null = null;
      try {
        if (ask && busy.size < config.ai.atOnce) row = await claim();
      } catch (e) { console.error("[sorting] can't reach the database", e); }
      if (row) {
        const job = sortOne(row).catch((e) => console.error("[sorting]", e)).finally(() => { busy.delete(job); wake(); });
        busy.add(job);
        continue;
      }
      await new Promise<void>((go) => {
        const timer = setTimeout(go, 3_000);
        wake = () => { clearTimeout(timer); go(); };
      });
    }
  }

  return {
    nudge, report, tidy,
    /** Sorts these again because the person asked. */
    again: (userId: string, ids: string[]) => requeue(userId, "id = ANY($3)", [ids]),
    start() {
      const running = loop();
      const timer = setInterval(() => void tidy().catch((e) => console.error("[tidy]", e)), 60_000);
      return async () => {
        stopping = true;
        clearInterval(timer);
        wake();
        await running;
        await Promise.all(busy);
      };
    },
    itemsOf: (userId: string, ids?: string[]) => itemsOf(db, userId, ids),
  };
}
export type Sorter = ReturnType<typeof makeSorter>;
