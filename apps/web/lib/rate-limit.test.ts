import { describe, expect, it } from "vitest";
import { handleChat } from "@/lib/chat/handler";
import { defaultDeps } from "@/lib/chat/turn";
import { clientKey, createMemoryLimiter, createSupabaseLimiter } from "./rate-limit";

const post = (body: unknown, ip = "1.2.3.4") =>
  new Request("http://x/api/chat", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `${ip}, 10.0.0.1` }, body: JSON.stringify(body) });

describe("rate limit", () => {
  it("memory: limit in window, then frees after the window", async () => {
    let now = 0;
    const l = createMemoryLimiter(2, 600, () => now);
    expect((await l.hit("a")).allowed).toBe(true);
    expect((await l.hit("a")).allowed).toBe(true);
    const blocked = await l.hit("a");
    expect(blocked).toEqual({ allowed: false, retryAfterS: 600 });
    expect((await l.hit("b")).allowed).toBe(true);
    now = 600_001;
    expect((await l.hit("a")).allowed).toBe(true);
  });

  it("key: first x-forwarded-for address, hashed, no raw IP", () => {
    const k = clientKey(post({}, "5.6.7.8"));
    expect(k).toBe(clientKey(post({}, "5.6.7.8")));
    expect(k).not.toBe(clientKey(post({}, "5.6.7.9")));
    expect(k).not.toContain("5.6.7.8");
  });

  it("/api/chat: 429 with a clear message and Retry-After after the limit", async () => {
    const deps = { ...defaultDeps({}), llm: null, limiter: createMemoryLimiter(2, 600, () => 0) };
    const body = { sessionId: "rl", message: "кофейня на Чиланзаре" };
    expect((await handleChat(post(body), deps)).status).toBe(200);
    expect((await handleChat(post(body), deps)).status).toBe(200);
    const r = await handleChat(post({ ...body, lang: "uz" }), deps);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("600");
    const j = (await r.json()) as { error: { code: string; message: string } };
    expect(j.error.code).toBe("rate_limited");
    expect(j.error.message).toContain("10 daqiqa");
    expect((await handleChat(post(body, "9.9.9.9"), deps)).status).toBe(200);
  });

  it("/api/chat: message over 1000 chars → 400 too_long, limiter not touched", async () => {
    let hits = 0;
    const deps = { ...defaultDeps({}), llm: null, limiter: { hit: async () => (hits++, { allowed: true, retryAfterS: 0 }) } };
    const r = await handleChat(post({ sessionId: "rl", message: "а".repeat(1001) }), deps);
    expect(r.status).toBe(400);
    const j = (await r.json()) as { error: { code: string; message: string } };
    expect(j.error.code).toBe("too_long");
    expect(j.error.message).toContain("1000");
    expect(hits).toBe(0);
  });

  it("/api/chat: limiter down → request goes through", async () => {
    const deps = { ...defaultDeps({}), llm: null, limiter: { hit: async () => { throw new Error("db down"); } } };
    expect((await handleChat(post({ sessionId: "rl", message: "кофейня" }), deps)).status).toBe(200);
  });

  it.runIf(Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY))("supabase rate_hit: blocks after the limit", async () => {
    const { createSupabaseClient } = await import("@/lib/data/supabase");
    const l = createSupabaseLimiter(createSupabaseClient(), 2, 60);
    const key = `test-${Math.random().toString(36).slice(2)}`;
    expect((await l.hit(key)).allowed).toBe(true);
    expect((await l.hit(key)).allowed).toBe(true);
    const r = await l.hit(key);
    expect(r.allowed).toBe(false);
    expect(r.retryAfterS).toBeGreaterThan(0);
  });
});
