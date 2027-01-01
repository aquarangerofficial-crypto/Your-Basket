import pg from "pg";

export type Db = pg.Pool;
type Queryable = Pick<pg.Pool, "query">;

export function connect(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 12 });
  // A dropped idle connection is replaced by the pool. Without a listener it would end the process.
  pool.on("error", (e) => console.error("[database]", e.message));
  return pool;
}

export async function inTransaction<T>(db: Db, job: (tx: pg.PoolClient) => Promise<T>): Promise<T> {
  const tx = await db.connect();
  try {
    await tx.query("BEGIN");
    const result = await job(tx);
    await tx.query("COMMIT");
    return result;
  } catch (e) {
    await tx.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    tx.release();
  }
}

/** Run in order, once each. Add new ones at the end; never edit an old one. */
const MIGRATIONS: string[] = [
  `
  CREATE TABLE batches (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    open boolean NOT NULL,
    reported boolean NOT NULL DEFAULT false,
    touched_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE items (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    batch_id text REFERENCES batches(id) ON DELETE SET NULL,
    status text NOT NULL CHECK (status IN ('processing', 'organized', 'failed')),
    data jsonb NOT NULL,
    hash text,
    size_bytes bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz,
    attempts int NOT NULL DEFAULT 0,
    failure text,
    run_after timestamptz NOT NULL DEFAULT now(),
    lease text,
    lease_until timestamptz
  );
  CREATE INDEX items_by_user ON items (user_id, created_at DESC);
  CREATE INDEX items_waiting ON items (run_after) WHERE status <> 'organized' AND deleted_at IS NULL;
  CREATE INDEX items_by_batch ON items (batch_id);
  CREATE UNIQUE INDEX items_same_file ON items (user_id, hash) WHERE hash IS NOT NULL AND deleted_at IS NULL;
  CREATE TABLE activity (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    at timestamptz NOT NULL DEFAULT now(),
    seen boolean NOT NULL DEFAULT false,
    groups jsonb NOT NULL
  );
  CREATE INDEX activity_by_user ON activity (user_id, at DESC);
  CREATE TABLE push_subscriptions (
    endpoint text PRIMARY KEY,
    user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    keys jsonb NOT NULL
  );
  CREATE TABLE usage_by_person (
    user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
    month date NOT NULL,
    sorts int NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, month)
  );
  CREATE TABLE usage_by_day (
    day date PRIMARY KEY,
    sorts int NOT NULL DEFAULT 0,
    input_tokens bigint NOT NULL DEFAULT 0,
    cached_tokens bigint NOT NULL DEFAULT 0,
    output_tokens bigint NOT NULL DEFAULT 0
  );
  -- Files to remove from storage. Kept apart so it outlives the item and the account.
  CREATE TABLE files_to_delete (key text PRIMARY KEY, after timestamptz NOT NULL DEFAULT now());
  `,
];

/** The auth library owns its own tables, and ours refer to them, so it goes first. */
export async function migrate(db: Db, authMigrations: () => Promise<void>): Promise<void> {
  // One server at a time, when several start together
  const lock = await db.connect();
  try {
    await lock.query("SELECT pg_advisory_lock(7203981)");
    await authMigrations();
    await lock.query("CREATE TABLE IF NOT EXISTS migrations (n int PRIMARY KEY)");
    const { rows } = await lock.query<{ n: number }>("SELECT n FROM migrations");
    const done = new Set(rows.map((r) => r.n));
    for (const [n, sql] of MIGRATIONS.entries()) {
      if (done.has(n)) continue;
      await lock.query(`BEGIN; ${sql}; INSERT INTO migrations VALUES (${n}); COMMIT;`);
    }
  } finally {
    await lock.query("SELECT pg_advisory_unlock(7203981)").catch(() => {});
    lock.release();
  }
}

/** Tells every server process that something of this person's changed. Ids only: the channel is small. */
export type Signal =
  | { user: string; type: "items"; ids: string[] }
  | { user: string; type: "sorted"; activity: string }
  | { user: string; type: "trouble"; ids: string[]; reason: string };

export const CHANNEL = "basket";
export async function signal(db: Queryable, s: Signal): Promise<void> {
  if ("ids" in s && s.ids.length > 100) {
    for (let i = 0; i < s.ids.length; i += 100) await signal(db, { ...s, ids: s.ids.slice(i, i + 100) });
    return;
  }
  await db.query("SELECT pg_notify($1, $2)", [CHANNEL, JSON.stringify(s)]);
}
