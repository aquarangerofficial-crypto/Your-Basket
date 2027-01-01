import { existsSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Ask } from "./ai";
import { makeApp } from "./app";
import { makeAuth, migrateAuth } from "./auth";
import type { Config } from "./config";
import { connect, migrate } from "./db";
import { emailer, type SendEmail } from "./email";
import { fileKey } from "./items";
import { makeLive } from "./live";
import { makePush } from "./push";
import { makeSorter } from "./sorter";
import { inS3, onDisk } from "./storage";

/** Everything wired together. Tests pass their own `ask` and `send`. */
export async function start(config: Config, { ask, send = emailer(config.email), site = "dist/site" }: { ask: Ask | null; send?: SendEmail; site?: string }) {
  const db = connect(config.databaseUrl);
  const storage = config.s3 ? inS3(config.s3) : onDisk(config.dataDir);
  const auth = makeAuth(config, db, send, async (userId) => {
    await db.query(
      `INSERT INTO files_to_delete (key) SELECT user_id || '/' || id || '/' || w FROM items, unnest(ARRAY['original', 'thumb']) w WHERE user_id = $1 ON CONFLICT DO NOTHING`, [userId]);
  });
  await migrate(db, () => migrateAuth(auth));
  const live = makeLive(config.databaseUrl);
  await live.start();
  const sorter = makeSorter({ db, storage, ask, config, push: makePush(config, db) });
  const stopSorter = sorter.start();
  const app = makeApp({ config, db, auth, storage, sorter, live });

  if (existsSync(site)) {
    app.use("/assets/*", async (c, next) => { await next(); c.header("cache-control", "public, max-age=31536000, immutable"); });
    app.use("*", serveStatic({ root: site }));
    app.get("*", serveStatic({ root: site, path: "index.html" })); // the app reads the address itself
  }
  const server = serve({ fetch: app.fetch, port: config.port });
  await new Promise<void>((ready) => server.once("listening", ready));
  return {
    port: (server.address() as AddressInfo).port, db, sorter, storage,
    async stop() {
      if ("closeAllConnections" in server) server.closeAllConnections();
      server.close();
      await stopSorter(); // lets items being sorted finish
      await live.stop();
      await db.end();
    },
  };
}
export { fileKey };
