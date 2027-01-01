import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import Anthropic from "@anthropic-ai/sdk";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { askClaude } from "./ai";
import { reply } from "./testing";

/** Stands in for api.anthropic.com, so what we send and how we read the answer is checked without spending anything. */
let answer: { status: number; body: unknown };
let got: { headers: Record<string, unknown>; body: Record<string, any> };
const api = createServer(async (req, res) => {
  let text = "";
  for await (const part of req) text += part;
  got = { headers: req.headers, body: JSON.parse(text) };
  res.writeHead(answer.status, { "content-type": "application/json" }).end(JSON.stringify(answer.body));
});
let ask: ReturnType<typeof askClaude>;
beforeAll(async () => {
  await new Promise<void>((r) => api.listen(0, r));
  ask = askClaude("claude-opus-5-6", new Anthropic({ apiKey: "test", baseURL: `http://localhost:${(api.address() as AddressInfo).port}`, maxRetries: 0 }));
});
afterAll(() => void api.close());

const message = (stop_reason: string, text: string) => ({ status: 200, body: {
  id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-6", stop_reason, stop_sequence: null, content: [{ type: "text", text }],
  usage: { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 2000, output_tokens: 300 } } });
const error = (status: number, type: string, text: string) => ({ status, body: { type: "error", error: { type, message: text } } });
const question = { prompt: "p", attachment: { type: "image/jpeg" as const, base64: "AAAA" }, careful: false };

describe("asking Claude", () => {
  it("sends the picture, caches the instructions and reads the structured answer", async () => {
    answer = message("end_turn", JSON.stringify(reply().reply));
    const a = await ask(question);
    expect(a.reply.bin).toBe("pets");
    expect(a.usage).toEqual({ input: 15, cached: 2000, output: 300 });
    expect(got.body.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(got.body.messages[0].content.map((c: { type: string }) => c.type)).toEqual(["image", "text"]);
    expect(got.body.output_config.effort).toBe("low");
    expect(got.body.output_config.format.type).toBe("json_schema");
    expect(JSON.stringify(got.body.output_config.format.schema)).toContain('"pets"');
    expect(got.body).not.toHaveProperty("temperature");
  });
  it.each([
    ["later", error(529, "overloaded_error", "busy")],
    ["later", error(429, "rate_limit_error", "slow down")],
    ["setup", error(401, "authentication_error", "bad key")],
    ["setup", error(400, "invalid_request_error", "Your credit balance is too low")],
    ["unclear", error(400, "invalid_request_error", "image could not be processed")],
    ["unclear", message("refusal", "")],
    ["unclear", message("schema_enforcement_failed", "{}")],
    ["unclear", message("max_tokens", '{"seen": "cut')],
  ])("calls it %s", async (kind, a) => {
    answer = a;
    await expect(ask(question)).rejects.toMatchObject({ kind });
  });
});
