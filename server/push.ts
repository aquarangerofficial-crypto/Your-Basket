import { WebPushError, sendNotification, setVapidDetails } from "web-push";
import type { Config } from "./config";
import type { Db } from "./db";

export function makePush(config: Config, db: Db) {
  if (config.push) setVapidDetails(config.contactEmail ? `mailto:${config.contactEmail}` : config.url, config.push.publicKey, config.push.privateKey);
  return async (userId: string, message: { body: string; path: string }): Promise<void> => {
    if (!config.push) return;
    const { rows } = await db.query<{ endpoint: string; keys: { p256dh: string; auth: string } }>("SELECT endpoint, keys FROM push_subscriptions WHERE user_id = $1", [userId]);
    await Promise.all(rows.map(async (s) => {
      try {
        await sendNotification(s, JSON.stringify(message), { TTL: 86_400 });
      } catch (e) {
        // The device said it's gone: uninstalled, or permission withdrawn
        if (e instanceof WebPushError && (e.statusCode === 404 || e.statusCode === 410)) await db.query("DELETE FROM push_subscriptions WHERE endpoint = $1", [s.endpoint]);
        else console.error("[push]", e);
      }
    }));
  };
}
