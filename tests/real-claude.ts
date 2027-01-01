/** Lets tests ask the real Claude through the Claude Code CLI, with the server's own instructions and model. */
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import type { Ask, Reply } from "../server/ai";
import { INSTRUCTIONS } from "../src/lib/organize";

const SHAPE = `\n\nReply with only one JSON object: {"seen": string, "medium": "photo"|"screenshot"|"scan"|"document"|"graphic"|"text", "photoType": "Selfie"|"Portrait"|"Group Photo"|"Family Photo"|"Friends"|"Pet"|"Food & Drinks"|"Travel"|"Landmark"|"Nature"|"Landscape"|"Outdoor Activity"|"Event"|"Celebration"|"Wedding"|"Birthday"|"Screenshot"|"Document"|"Product"|"Shopping"|"Home & Interior"|"Outfit & Fashion"|"Vehicle"|"Object"|"Artwork"|"Other"|null, "bin": string, "secondBin": string|null, "confidence": number, "reason": string, "title": string, "summary": string, "details": [{"label": string, "value": string}], "tags": [string], "text": string, "eventDate": string|null, "private": boolean}`;
let running = 0;
const waiting: (() => void)[] = [];

export const askRealClaude = (model = "opus"): Ask => async ({ prompt, attachment, careful }) => {
  if (running >= 6) await new Promise<void>((go) => waiting.push(go)); else running++;
  try {
    const child = spawn("claude", ["-p", "--model", model, "--effort", careful ? "high" : "low", "--tools", "", "--system-prompt", INSTRUCTIONS + SHAPE,
      "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--setting-sources", "", "--strict-mcp-config"],
      { cwd: tmpdir(), stdio: ["pipe", "pipe", "ignore"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    const source = attachment && { type: "base64", media_type: attachment.type, data: attachment.base64 };
    child.stdin.end(JSON.stringify({ type: "user", message: { role: "user", content: [
      ...(source ? [{ type: attachment.type === "application/pdf" ? "document" : "image", source }] : []), { type: "text", text: prompt }] } }) + "\n");
    await new Promise((done) => child.on("close", done));
    const r = out.split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((e) => e.type === "result");
    if (!r || r.is_error) throw new Error(r?.result ?? "no result");
    const u = r.usage;
    return { reply: JSON.parse(r.result.slice(r.result.indexOf("{"), r.result.lastIndexOf("}") + 1)) as Reply, usage: { input: u.input_tokens + u.cache_creation_input_tokens, cached: u.cache_read_input_tokens, output: u.output_tokens } };
  } finally { const next = waiting.shift(); if (next) next(); else running--; }
};
