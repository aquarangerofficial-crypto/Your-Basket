// Real pictures, the server's own image handling and questions, and the real Claude.
// npx tsx tests/recognize.ts <folder with expect.json> [model]
import { readFile } from "node:fs/promises";
import path from "node:path";
import { identify, readForAi } from "../server/content";
import { isLastResort } from "../src/lib/bins";
import { newItem, toPatch, UNSURE } from "../src/lib/item";
import { itemPrompt } from "../src/lib/organize";
import { askRealClaude } from "./real-claude";

const [dir, model] = process.argv.slice(2);
const expect = JSON.parse(await readFile(path.join(dir!, "expect.json"), "utf8")) as Record<string, string[]>;
const ask = askRealClaude(model);
let wrong = 0, output = 0;
await Promise.all(Object.entries(expect).map(async ([name, bins]) => {
  const bytes = await readFile(path.join(dir!, name));
  const content = await readForAi(bytes, (await identify(bytes, name))!);
  const item = newItem("x", { kind: "photo", title: "IMG", fileName: "IMG_0001.jpg" });
  const shown = { text: content.text, pictured: true };
  let a = await ask({ prompt: itemPrompt(item, shown), attachment: content.attachment, careful: false });
  let p = toPatch(a.reply, item), looks = 1;
  output += a.usage.output;
  if (isLastResort(p.category!) || p.confidence! < UNSURE) { a = await ask({ prompt: itemPrompt(item, shown, { bin: p.category!, seen: a.reply.seen }), attachment: content.attachment, careful: true }); p = toPatch(a.reply, item); looks = 2; output += a.usage.output; }
  const ok = bins.includes(p.category!);
  if (!ok) wrong++;
  console.log(`${ok ? "ok   " : "WRONG"} ${name.padEnd(20)} ${p.category!.padEnd(18)} ${p.confidence}${looks > 1 ? " (2 looks)" : ""}${p.isPrivate ? " (private)" : ""} ${p.title}`);
}));
const n = Object.keys(expect).length;
console.log(`${n - wrong} of ${n} as expected, ${Math.round(output / n)} tokens written on average`);
