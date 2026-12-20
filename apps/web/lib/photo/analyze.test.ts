import { describe, expect, it } from "vitest";
import type { LlmClient } from "@/lib/chat/live";
import { createMemoryLimiter } from "@/lib/rate-limit";
import { handlePhoto } from "./analyze";

const img = "A".repeat(200);
const req = (body: unknown) => new Request("http://x/api/photo", { method: "POST", body: JSON.stringify(body), headers: { "x-forwarded-for": "1.2.3.4" } });
function fakeLlm(text: string, stop = "end_turn") {
  const calls: unknown[] = [];
  const llm: LlmClient = { messages: { create: async (b) => { calls.push(b); return { content: [{ type: "text", text }], stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } } as never; } } };
  return { llm, calls };
}

describe("POST /api/photo", () => {
  it("картинка уходит в Sonnet, текст возвращается", async () => {
    const { llm, calls } = fakeLlm("- Вход с улицы.");
    const res = await handlePhoto(req({ image: img, mediaType: "image/jpeg", format: "coffee" }), { llm });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "- Вход с улицы." });
    const body = calls[0] as { model: string; messages: { content: { type: string }[] }[] };
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.messages[0]!.content[0]!.type).toBe("image");
  });
  it("без ключа — 503 с понятным текстом, кривой запрос — 400", async () => {
    expect((await handlePhoto(req({ image: img, mediaType: "image/jpeg" }), { llm: null })).status).toBe(503);
    expect((await handlePhoto(req({ image: img, mediaType: "image/gif" }), { llm: fakeLlm("x").llm })).status).toBe(400);
  });
  it("отказ модели — 502, лимит — 429", async () => {
    expect((await handlePhoto(req({ image: img, mediaType: "image/png" }), { llm: fakeLlm("", "refusal").llm })).status).toBe(502);
    const limiter = createMemoryLimiter(() => 0);
    const { llm } = fakeLlm("ok");
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await handlePhoto(req({ image: img, mediaType: "image/png" }), { llm, limiter })).status;
    expect(last).toBe(429);
  });
});
