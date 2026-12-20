import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { HAIKU, SONNET, finishedText, modelSay, replyParams, type LlmClient } from "./live";

const msg = (content: unknown[], stop = "end_turn") => ({ stop_reason: stop, content }) as unknown as Anthropic.Message;

describe("replyParams (claude-api skill: Haiku 5.5 adaptive + effort, Sonnet 5.5 between_tools)", () => {
  it("Haiku — effort low с запасом токенов на раздумья, без disabled/budget_tokens; Sonnet (deep) — between_tools", () => {
    const h = replyParams(HAIKU, 300) as Record<string, unknown>;
    expect(h).toMatchObject({ model: HAIKU, output_config: { effort: "low" } });
    expect(h.max_tokens as number).toBeGreaterThanOrEqual(1300);
    expect(h.thinking).toBeUndefined(); // adaptive по умолчанию; budget_tokens у Haiku 5.5 — 400
    expect(h.temperature).toBeUndefined();
    expect(replyParams(SONNET, 200)).toMatchObject({ max_tokens: 200, thinking: { type: "between_tools" } });
    expect((replyParams(SONNET, 200) as Record<string, unknown>).output_config).toBeUndefined(); // between_tools только при effort ≤ high
  });
  it("Opus больше не используется", async () => {
    expect(Object.keys(await import("./live"))).not.toContain("OPUS");
  });
  it("текст после блока thinking доходит; упёрся в лимит или отказ — пусто", () => {
    expect(finishedText(msg([{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: "Место сильное." }]))).toBe("Место сильное.");
    expect(finishedText(msg([{ type: "thinking", thinking: "", signature: "s" }], "max_tokens"))).toBe("");
    expect(finishedText(msg([{ type: "text", text: "..." }], "refusal"))).toBe("");
  });
  it("markdown в ответе модели снимается", () => {
    expect(finishedText(msg([{ type: "text", text: "**Рекомендую** неделю:\n- поток\n- выходные" }]))).toBe("Рекомендую неделю:\nпоток\nвыходные");
  });
  it("ответ, упёршийся в лимит, не уходит пользователю", async () => {
    const client: LlmClient = { messages: { create: async () => msg([{ type: "text", text: "Нашёл 4 адреса в Чиланза" }], "max_tokens") } };
    expect(await modelSay(client, { places: 4 }, "Нашёл 4 адреса.", "ru", SONNET)).toBeUndefined();
  });
});
