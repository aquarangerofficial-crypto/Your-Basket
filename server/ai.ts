import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { BIN_SLUGS, PHOTO_TYPES } from "../src/lib/bins";
import { INSTRUCTIONS } from "../src/lib/organize";

const bin = z.enum(BIN_SLUGS as [string, ...string[]]);
const Reply = z.object({
  seen: z.string(),
  medium: z.enum(["photo", "screenshot", "scan", "document", "graphic", "text"]),
  photoType: z.enum(Object.keys(PHOTO_TYPES) as [string, ...string[]]).nullable(),
  bin,
  secondBin: bin.nullable(),
  confidence: z.number(),
  reason: z.string(),
  title: z.string(),
  summary: z.string(),
  details: z.array(z.object({ label: z.string(), value: z.string() })),
  tags: z.array(z.string()),
  text: z.string(),
  eventDate: z.string().nullable(),
  private: z.boolean(),
});
export type Reply = z.infer<typeof Reply>;

export interface Question {
  prompt: string;
  attachment?: { type: "image/jpeg" | "application/pdf"; base64: string };
  /** A second look at something hard. */
  careful: boolean;
}
export interface Answer { reply: Reply; usage: { input: number; cached: number; output: number } }
export type Ask = (q: Question) => Promise<Answer>;

/**
 * - later: passing trouble, or the service is busy. Worth trying again by itself.
 * - setup: the key or account needs the operator. Also tried again, much later.
 * - unclear: it was looked at, without a usable answer.
 */
export class AiTrouble extends Error {
  constructor(readonly kind: "later" | "setup" | "unclear", message: string) { super(message); }
}

export function askClaude(model: string, client = new Anthropic({ timeout: 120_000 })): Ask {
  return async ({ prompt, attachment, careful }) => {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    if (attachment?.type === "image/jpeg") content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: attachment.base64 } });
    if (attachment?.type === "application/pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: attachment.base64 } });
    content.push({ type: "text", text: prompt });
    try {
      const r = await client.beta.messages.parse({
        model,
        max_tokens: 16_000,
        system: [{ type: "text", text: INSTRUCTIONS, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content }],
        output_config: { effort: careful ? "high" : "low", format: betaZodOutputFormat(Reply) },
        // If a safety check declines harmless material, another model gets a try in the same request
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      });
      if (r.stop_reason !== "end_turn" || !r.parsed_output) throw new AiTrouble("unclear", `stopped with ${r.stop_reason}`);
      return {
        reply: r.parsed_output,
        usage: { input: r.usage.input_tokens + (r.usage.cache_creation_input_tokens ?? 0), cached: r.usage.cache_read_input_tokens ?? 0, output: r.usage.output_tokens },
      };
    } catch (e) {
      if (e instanceof AiTrouble) throw e;
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError || e instanceof Anthropic.NotFoundError) throw new AiTrouble("setup", e.message);
      if (e instanceof Anthropic.BadRequestError) {
        // An account out of credit also answers 400, and isn't the picture's fault
        throw new AiTrouble(/credit balance|billing/i.test(e.message) ? "setup" : "unclear", e.message);
      }
      if (e instanceof Anthropic.APIError) throw new AiTrouble("later", e.message); // 429, 5xx, no connection
      throw new AiTrouble("unclear", e instanceof Error ? e.message : String(e)); // a reply that didn't parse
    }
  };
}
