import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { HAIKU, OPUS, SONNET, modelSay, replyParams, type LlmClient } from "./live";

describe("replyParams", () => {
  it("Sonnet без раздумий, Opus — adaptive/low с запасом, Haiku — effort low с запасом", () => {
    expect(replyParams(SONNET, 200)).toMatchObject({ max_tokens: 200, thinking: { type: "between_tools" } });
    expect(replyParams(OPUS, 200)).toMatchObject({ thinking: { type: "adaptive" }, output_config: { effort: "low" } });
    expect((replyParams(OPUS, 200) as { max_tokens: number }).max_tokens).toBeGreaterThan(200);
    expect(replyParams(HAIKU, 300)).toMatchObject({ model: HAIKU, output_config: { effort: "low" } });
    expect((replyParams(HAIKU, 300) as { max_tokens: number }).max_tokens).toBeGreaterThan(300);
  });
  it("ответ, упёршийся в лимит, не уходит пользователю", async () => {
    const client: LlmClient = { messages: { create: async () => ({ stop_reason: "max_tokens", content: [{ type: "text", text: "Нашёл 4 адреса в Чиланза" }] }) as unknown as Anthropic.Message } };
    expect(await modelSay(client, { places: 4 }, "Нашёл 4 адреса.", "ru", SONNET)).toBeUndefined();
  });
});
