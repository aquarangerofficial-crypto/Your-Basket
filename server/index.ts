import { askClaude } from "./ai";
import { config } from "./config";
import { start } from "./start";

const running = await start(config, { ask: config.ai.enabled ? askClaude(config.ai.model) : null });
console.log(`Your Basket is listening on port ${running.port}, for ${config.url}`);
if (!config.ai.enabled) console.warn("ANTHROPIC_API_KEY is not set: things are saved, and wait to be sorted until it is.");
if (!config.email) console.warn("Email is not set up: addresses aren't checked and passwords can't be reset. Set it up before opening to the public.");
if (!config.s3 && config.production) console.warn(`Files are kept in ${config.dataDir}. Make sure that is a permanent disk, or set up S3 storage.`);

for (const s of ["SIGTERM", "SIGINT"] as const)
  process.once(s, () => void running.stop().then(() => process.exit(0), () => process.exit(1)));
