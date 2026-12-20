import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { handleChat, meteredLlm } from "@/lib/chat/handler";
import type { LlmClient } from "@/lib/chat/live";
import { defaultDeps } from "@/lib/chat/turn";
import {
  CHAT_LIMITS, TURN_TOKEN_RESERVE, clientIpKey, cookieKey, createMemoryBudget, createMemoryLimiter, createSupabaseBudget, createSupabaseLimiter,
  sessionCookie, sessionFromCookie, signedSid, verifySignedSid, SESSION_COOKIE,
} from "./rate-limit";

const SID_A = "11111111-1111-4111-8111-111111111111";
const SID_B = "22222222-2222-4222-8222-222222222222";
const post = (body: unknown, opts: { ip?: string; sid?: string; raw?: string } = {}) =>
  new Request("http://x/api/chat", {
    method: "POST",
    headers: {
      "content-type": "application/json", "x-forwarded-for": `${opts.ip ?? "1.2.3.4"}, 10.0.0.1`,
      ...(opts.sid || opts.raw ? { cookie: `foo=1; ${SESSION_COOKIE}=${opts.raw ?? signedSid(opts.sid!)}` } : {}),
    },
    body: JSON.stringify(body),
  });
const body = { sessionId: "rl", message: "кофейня на Чиланзаре" };
const errOf = async (r: Response) => ((await r.json()) as { error: { code: string; message: string } }).error;

describe("chat limits", () => {
  it("memory limiter: limit in window, frees after the window", async () => {
    let now = 0;
    const l = createMemoryLimiter(() => now);
    expect((await l.hit("a", 2, 600)).allowed).toBe(true);
    expect((await l.hit("a", 2, 600)).allowed).toBe(true);
    expect(await l.hit("a", 2, 600)).toEqual({ allowed: false, retryAfterS: 600 });
    expect((await l.hit("b", 2, 600)).allowed).toBe(true);
    now = 600_001;
    expect((await l.hit("a", 2, 600)).allowed).toBe(true);
  });

  it("session cookie: signed uuid kept, missing or forged → new one", () => {
    expect(sessionFromCookie(post({}, { sid: SID_A }))).toEqual({ sid: SID_A, isNew: false });
    const fresh = sessionFromCookie(post({}, { raw: "x'; drop" }));
    expect(fresh.isNew).toBe(true);
    expect(fresh.sid).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("QA M3: an unsigned (legacy) or re-signed uuid cookie is treated as cookieless and gets a signed one", async () => {
    // Голый uuid — так выглядели cookie до подписи; любой мог подставить свой.
    expect(sessionFromCookie(post({}, { raw: SID_A })).isNew).toBe(true);
    // Чужая подпись (другой ключ) и подмена uuid при старой подписи.
    const other = signedSid(SID_A, Buffer.alloc(32, 7));
    expect(sessionFromCookie(post({}, { raw: other })).isNew).toBe(true);
    const swapped = `${SID_B}.${signedSid(SID_A).split(".")[1]}`;
    expect(sessionFromCookie(post({}, { raw: swapped })).isNew).toBe(true);
    expect(verifySignedSid(signedSid(SID_B))).toBe(SID_B);
    // Чат с неподписанной cookie: корзина «без cookie» и новая подписанная cookie в ответе.
    const r = await handleChat(post(body, { raw: SID_A }), { ...defaultDeps({}), llm: null, limiter: createMemoryLimiter(() => 0) });
    const set = r.headers.get("set-cookie") ?? "";
    const value = /^nuqta_sid=([^;]+)/.exec(set)![1]!;
    expect(verifySignedSid(value)).not.toBeNull();
    expect(value.startsWith(SID_A)).toBe(false);
    expect(sessionCookie(SID_A)).toContain(`${SESSION_COOKIE}=${SID_A}.`);
  });

  it("cookie key: NUQTA_COOKIE_SECRET, else derived from SUPABASE_SERVICE_ROLE_KEY; different secrets → different keys", () => {
    const a = cookieKey({ NUQTA_COOKIE_SECRET: "s1" }), b = cookieKey({ NUQTA_COOKIE_SECRET: "s2" });
    expect(a.equals(b)).toBe(false);
    expect(cookieKey({ NUQTA_COOKIE_SECRET: "s1" }).equals(a)).toBe(true);
    const d = cookieKey({ SUPABASE_SERVICE_ROLE_KEY: "srk" });
    expect(d.equals(cookieKey({ SUPABASE_SERVICE_ROLE_KEY: "srk" }))).toBe(true);
    expect(d.equals(cookieKey({ NUQTA_COOKIE_SECRET: "srk" }))).toBe(false);
    expect(verifySignedSid(signedSid(SID_A, a), b)).toBeNull();
  });

  it("ip key: first x-forwarded-for address, hashed", () => {
    const k = clientIpKey(post({}, { ip: "5.6.7.8" }));
    expect(k).toBe(clientIpKey(post({}, { ip: "5.6.7.8" })));
    expect(k).not.toBe(clientIpKey(post({}, { ip: "5.6.7.9" })));
    expect(k).not.toContain("5.6.7.8");
  });

  it("one NAT: 20 per session, other sessions on the same IP keep going", async () => {
    const deps = { ...defaultDeps({}), llm: null, limiter: createMemoryLimiter(() => 0) };
    for (let i = 0; i < 20; i++) expect((await handleChat(post(body, { sid: SID_A }), deps)).status).toBe(200);
    const r = await handleChat(post({ ...body, lang: "uz" }, { sid: SID_A }), deps);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("600");
    const e = await errOf(r);
    expect(e.code).toBe("rate_limited");
    expect(e.message).toContain("10 daqiqa");
    expect((await handleChat(post(body, { sid: SID_B }), deps)).status).toBe(200);
  });

  it("IP ceiling 300/10 min catches floods with fresh cookies", async () => {
    const deps = { ...defaultDeps({}), llm: null, limiter: createMemoryLimiter(() => 0) };
    const sidN = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    for (let i = 0; i < 300; i++) expect((await handleChat(post(body, { sid: sidN(i) }), deps)).status).not.toBe(429);
    const r = await handleChat(post(body, { sid: sidN(999) }), deps);
    expect(r.status).toBe(429);
  }, 60_000);

  it("requests without a cookie do not get a fresh 20 each: counted together per IP (60/10 min)", async () => {
    const deps = { ...defaultDeps({}), llm: null, limiter: createMemoryLimiter(() => 0) };
    for (let i = 0; i < CHAT_LIMITS.cookieless.limit; i++) expect((await handleChat(post(body, { ip: "7.7.7.7" }), deps)).status).toBe(200);
    const r = await handleChat(post(body, { ip: "7.7.7.7" }), deps);
    expect(r.status).toBe(429);
    expect(r.headers.get("set-cookie")).toMatch(new RegExp(`^${SESSION_COOKIE}=`));
    // Соседи по NAT с cookie не задеты.
    expect((await handleChat(post(body, { ip: "7.7.7.7", sid: SID_B }), deps)).status).toBe(200);
  }, 60_000);

  it("new visitor gets an HttpOnly session cookie", async () => {
    const r = await handleChat(post(body), { ...defaultDeps({}), llm: null, limiter: createMemoryLimiter(() => 0) });
    expect(r.headers.get("set-cookie")).toMatch(new RegExp(`^${SESSION_COOKIE}=[0-9a-f-]{36}\\.[A-Za-z0-9_-]{32};.*HttpOnly`));
    const known = await handleChat(post(body, { sid: SID_A }), { ...defaultDeps({}), llm: null });
    expect(known.headers.get("set-cookie")).toBeNull();
  });

  it("message over 1000 chars → 400 too_long, limiter untouched", async () => {
    let hits = 0;
    const deps = { ...defaultDeps({}), llm: null, limiter: { hit: async () => (hits++, { allowed: true, retryAfterS: 0 }) } };
    const r = await handleChat(post({ sessionId: "rl", message: "а".repeat(1001) }), deps);
    expect(r.status).toBe(400);
    const e = await errOf(r);
    expect(e.code).toBe("too_long");
    expect(e.message).toContain("1000");
    expect(hits).toBe(0);
  });

  it("limiter down → request goes through", async () => {
    const deps = { ...defaultDeps({}), llm: null, limiter: { hit: async () => { throw new Error("db down"); } } };
    expect((await handleChat(post(body), deps)).status).toBe(200);
  });

  it("token budget: usage is counted; over budget the model is not called", async () => {
    let calls = 0;
    const llm: LlmClient = {
      messages: { create: async () => (calls++, { content: [], usage: { input_tokens: 70, output_tokens: 30 } } as unknown as Anthropic.Message) },
    };
    const budget = createMemoryBudget(150, () => 0);
    const m = meteredLlm(llm, budget);
    await m.messages.create({} as Anthropic.MessageCreateParamsNonStreaming);
    expect(await budget.available()).toBe(true);
    await m.messages.create({} as Anthropic.MessageCreateParamsNonStreaming);
    expect(await budget.available()).toBe(false);
    calls = 0;
    const r = await handleChat(post(body), { ...defaultDeps({}), llm, budget });
    expect(r.status).toBe(200);
    await r.text();
    expect(calls).toBe(0);
  });

  it("deep (Sonnet): own per-session cap, then Haiku; no deep without a session cookie", async () => {
    const models: string[] = [];
    const llm: LlmClient = {
      messages: { create: async (b) => (models.push((b as { model: string }).model), { content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } } as unknown as Anthropic.Message) },
    };
    const deps = { ...defaultDeps({}), llm, limiter: createMemoryLimiter(() => 0) };
    const deep = { sessionId: "deep", message: "кофейня на Чиланзаре, аренда до $700", deep: true };
    const sonnetTurns = async (opts: { sid?: string }) => {
      models.length = 0;
      await (await handleChat(post(deep, opts), deps)).text();
      return models.includes("claude-sonnet-5-5");
    };
    for (let i = 0; i < CHAT_LIMITS.deep.limit; i++) expect(await sonnetTurns({ sid: SID_A })).toBe(true);
    expect(await sonnetTurns({ sid: SID_A })).toBe(false);
    expect(models.length).toBeGreaterThan(0); // ход всё равно идёт, на Haiku
    expect(await sonnetTurns({ sid: SID_B })).toBe(true);
    expect(await sonnetTurns({})).toBe(false);
  });

  it("budget is reserved before the turn: parallel requests cannot overshoot", async () => {
    const b = createMemoryBudget(TURN_TOKEN_RESERVE.normal * 2, () => 0);
    const got = await Promise.all([1, 2, 3, 4].map(() => b.reserve(TURN_TOKEN_RESERVE.normal)));
    expect(got.filter(Boolean)).toHaveLength(2);
    await b.add(-TURN_TOKEN_RESERVE.normal);
    expect(await b.reserve(TURN_TOKEN_RESERVE.normal)).toBe(true);
  });

  it("chat turn reserves and then releases its reserve; actual usage stays counted", async () => {
    const llm: LlmClient = {
      messages: { create: async () => ({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 70, output_tokens: 30 } } as unknown as Anthropic.Message) },
    };
    let used = 0;
    const seen: number[] = [];
    const budget = {
      available: async () => true,
      add: async (t: number) => { used += t; },
      reserve: async (t: number) => { used += t; seen.push(used); return true; },
    };
    const r = await handleChat(post({ ...body, sessionId: "rl-reserve" }, { sid: SID_A }), { ...defaultDeps({}), llm, budget });
    await r.text();
    await new Promise((res) => setTimeout(res, 0));
    expect(seen[0]).toBe(TURN_TOKEN_RESERVE.normal);
    expect(used % 100).toBe(0);
    expect(used).toBeGreaterThan(0);
    expect(used).toBeLessThan(TURN_TOKEN_RESERVE.normal);
  });

  it("no budget left → reserve refused, model not called", async () => {
    let calls = 0;
    const llm: LlmClient = { messages: { create: async () => (calls++, { content: [], usage: { input_tokens: 1, output_tokens: 1 } } as unknown as Anthropic.Message) } };
    const budget = createMemoryBudget(TURN_TOKEN_RESERVE.normal - 1, () => 0);
    await (await handleChat(post(body, { sid: SID_A }), { ...defaultDeps({}), llm, budget })).text();
    expect(calls).toBe(0);
  });

  it("memory budget resets on a new UTC day", async () => {
    let now = Date.UTC(2026, 11, 20, 23, 0);
    const b = createMemoryBudget(10, () => now);
    await b.add(10);
    expect(await b.available()).toBe(false);
    now = Date.UTC(2026, 11, 21, 0, 1);
    expect(await b.available()).toBe(true);
  });

  const cloud = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
  it.runIf(cloud)("supabase rate_hit blocks after the limit; tokens_today/tokens_add work", async () => {
    const { createSupabaseClient } = await import("@/lib/data/supabase");
    const db = createSupabaseClient();
    const l = createSupabaseLimiter(db);
    const key = `test-${Math.random().toString(36).slice(2)}`;
    expect((await l.hit(key, 2, 60)).allowed).toBe(true);
    expect((await l.hit(key, 2, 60)).allowed).toBe(true);
    const r = await l.hit(key, 2, 60);
    expect(r.allowed).toBe(false);
    expect(r.retryAfterS).toBeGreaterThan(0);
    const b = createSupabaseBudget(db, Number.MAX_SAFE_INTEGER);
    await b.add(1);
    expect(await b.available()).toBe(true);
    expect(await createSupabaseBudget(db, 0).available()).toBe(false);
  });
});
