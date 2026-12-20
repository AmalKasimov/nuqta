import { describe, expect, it } from "vitest";
import type { LlmClient } from "@/lib/chat/live";
import { createMemoryBudget, createMemoryLimiter, PHOTO_TOKEN_RESERVE, SESSION_COOKIE, signedSid } from "@/lib/rate-limit";
import { handlePhoto, validImage } from "./analyze";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const pad = (head: Buffer) => Buffer.concat([head, Buffer.alloc(150 - head.length, 1)]).toString("base64");
/** Картинка с настоящей сигнатурой: роут проверяет base64 и первые байты до вызова модели. */
const img = pad(PNG);
const jpg = pad(JPEG);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const req = (body: unknown) => new Request("http://x/api/photo", { method: "POST", body: JSON.stringify(body), headers: { "x-forwarded-for": "1.2.3.4" } });
function fakeLlm(text: string, stop = "end_turn") {
  const calls: unknown[] = [];
  const llm: LlmClient = { messages: { create: async (b) => { calls.push(b); return { content: [{ type: "text", text }], stop_reason: stop, usage: { input_tokens: 1, output_tokens: 1 } } as never; } } };
  return { llm, calls };
}

describe("POST /api/photo", () => {
  it("картинка уходит в Haiku, текст возвращается", async () => {
    const { llm, calls } = fakeLlm("- Вход с улицы.");
    const res = await handlePhoto(req({ image: jpg, mediaType: "image/jpeg", format: "coffee" }), { llm });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: "- Вход с улицы." });
    const body = calls[0] as { model: string; messages: { content: { type: string }[] }[] };
    expect(body.model).toBe("claude-haiku-5-5");
    expect(body.messages[0]!.content[0]!.type).toBe("image");
  });
  it("без ключа — 503 с понятным текстом, кривой запрос — 400", async () => {
    expect((await handlePhoto(req({ image: jpg, mediaType: "image/jpeg" }), { llm: null })).status).toBe(503);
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
  it("лимит по сессии: одна сессия упирается в 10, соседняя за тем же IP идёт дальше; потолок по IP общий", async () => {
    const limiter = createMemoryLimiter(() => 0);
    const { llm } = fakeLlm("ok");
    // С подписанной cookie (обычный браузер после первого хода чата): сессия — cookie.
    const withSid = (sid: string) => new Request("http://x/api/photo", {
      method: "POST", body: JSON.stringify({ image: img, mediaType: "image/png" }),
      headers: { "x-forwarded-for": "9.9.9.9", cookie: `${SESSION_COOKIE}=${signedSid(sid)}` },
    });
    for (let i = 0; i < 10; i++) expect((await handlePhoto(withSid(uuid(1)), { llm, limiter })).status).toBe(200);
    expect((await handlePhoto(withSid(uuid(1)), { llm, limiter })).status).toBe(429);
    expect((await handlePhoto(withSid(uuid(2)), { llm, limiter })).status).toBe(200);
    for (let i = 0; i < 60; i++) await handlePhoto(withSid(uuid(100 + i)), { llm, limiter });
    expect((await handlePhoto(withSid(uuid(999)), { llm, limiter })).status).toBe(429);
  });

  it("без подписанной cookie x-session-id не обходит лимит: такие запросы с IP — одна корзина; cookie ставится", async () => {
    const limiter = createMemoryLimiter(() => 0);
    const { llm } = fakeLlm("ok");
    const rotating = (n: number) => new Request("http://x/api/photo", {
      method: "POST", body: JSON.stringify({ image: img, mediaType: "image/png" }), headers: { "x-forwarded-for": "8.8.4.4", "x-session-id": uuid(n) },
    });
    const first = await handlePhoto(rotating(0), { llm, limiter });
    expect(first.headers.get("set-cookie")).toMatch(new RegExp(`^${SESSION_COOKIE}=[0-9a-f-]{36}\\.`));
    for (let i = 1; i < 20; i++) expect((await handlePhoto(rotating(i), { llm, limiter })).status).toBe(200);
    expect((await handlePhoto(rotating(20), { llm, limiter })).status).toBe(429);
  });

  it("кривой base64 или не та сигнатура → 400 bad_image до вызова модели", async () => {
    const { llm, calls } = fakeLlm("ok");
    for (const image of ["A".repeat(200), "@".repeat(200), pad(PNG).slice(0, -1) + "!", jpg]) {
      const r = await handlePhoto(req({ image, mediaType: "image/png" }), { llm });
      expect(r.status).toBe(400);
      expect(((await r.json()) as { error: { code: string } }).error.code).toBe("bad_image");
    }
    expect(calls).toHaveLength(0);
    expect(validImage(img, "image/png")).toBe(true);
    expect(validImage(pad(Buffer.from("RIFF\0\0\0\0WEBP")), "image/webp")).toBe(true);
  });

  it("бюджет: резерв до вызова и возврат после; нет бюджета — 503 no_model без вызова модели", async () => {
    const budget = createMemoryBudget(PHOTO_TOKEN_RESERVE, () => 0);
    const { llm, calls } = fakeLlm("ok");
    expect((await handlePhoto(req({ image: img, mediaType: "image/png" }), { llm, budget })).status).toBe(200);
    await new Promise((r) => setTimeout(r, 0));
    expect(await budget.reserve(PHOTO_TOKEN_RESERVE)).toBe(true); // резерв вернулся
    const r = await handlePhoto(req({ image: img, mediaType: "image/png" }), { llm, budget });
    expect(r.status).toBe(503);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("no_model");
    expect(calls).toHaveLength(1);
  });
});
