import { randomUUID } from "node:crypto";
import { newItem, readItem, type Item } from "../src/lib/item";
import type { Db } from "./db";

export interface Row {
  id: string; user_id: string; batch_id: string | null; status: Item["status"]; data: Record<string, unknown>;
  hash: string | null; created_at: Date; attempts: number; failure: string | null; lease: string | null;
}
export const COLUMNS = "id, user_id, batch_id, status, data, hash, created_at, attempts, failure, lease";

export const toItem = (r: Row): Item =>
  readItem(r.id, { ...r.data, status: r.status, hash: r.hash, createdAt: r.created_at.getTime(), attempts: r.attempts, failure: r.failure });

/** The part of an item kept as JSON. What has a column of its own lives only there. */
export function toData(item: Partial<Item>): Partial<Item> {
  const { id: _i, status: _s, hash: _h, createdAt: _c, attempts: _a, failure: _f, ...data } = item;
  return data;
}

export const newId = () => randomUUID();
export const fileKey = (userId: string, itemId: string, which: "original" | "thumb") => `${userId}/${itemId}/${which}`;

export async function insertItem(
  db: Pick<Db, "query">, userId: string, id: string,
  fields: Parameters<typeof newItem>[1], more: { batchId: string | null; hash?: string | null; size?: number },
): Promise<Item | null> {
  const { rows } = await db.query<Row>(
    `INSERT INTO items (id, user_id, batch_id, status, data, hash, size_bytes) VALUES ($1, $2, $3, 'processing', $4, $5, $6)
     ON CONFLICT (user_id, hash) WHERE hash IS NOT NULL AND deleted_at IS NULL DO NOTHING RETURNING ${COLUMNS}`,
    [id, userId, more.batchId, toData(newItem(id, fields)), more.hash ?? null, more.size ?? 0],
  );
  return rows[0] ? toItem(rows[0]) : null;
}

export async function itemsOf(db: Db, userId: string, ids?: string[]): Promise<Item[]> {
  const { rows } = await db.query<Row>(
    `SELECT ${COLUMNS} FROM items WHERE user_id = $1 AND deleted_at IS NULL ${ids ? "AND id = ANY($2)" : ""} ORDER BY created_at DESC LIMIT 20000`,
    ids ? [userId, ids] : [userId],
  );
  return rows.map(toItem);
}
