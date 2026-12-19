// Сценарий v7: 5 запросов, каждая цифра в тексте и карточках есть в результатах инструментов; каждое SSE-событие проходит zod.
import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { Card, ChatEventSchemas, ChatHistoryResponse, type CardAction, type ChatRequest } from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import { createFixturesSource } from "@/lib/data/fixtures";
import type { DataSource } from "@/lib/data";
import { haikuVerdict } from "./live";
import { handleChat, handleHistory, handleParse } from "./handler";
import type { LlmClient } from "./live";
import { collectNumbers, extractNumbers, ungroundedNumbers } from "./numbers";
import { parseRequest } from "./parse";
import { createMemoryStore } from "./store";
import type { ChatDeps } from "./turn";

type Ev = { event: string; data: unknown };

async function readSse(res: Response): Promise<Ev[]> {
  expect(res.headers.get("content-type")).toContain("text/event-stream");
  const raw = await res.text();
  return raw.split("\n\n").filter(Boolean).map((frame) => {
    const [e, d] = frame.split("\n");
    return { event: e!.replace("event: ", ""), data: JSON.parse(d!.replace("data: ", "")) as unknown };
  });
}

function validate(events: Ev[]) {
  for (const e of events) {
    const schema = ChatEventSchemas[e.event as keyof typeof ChatEventSchemas];
    expect(schema, `unknown event ${e.event}`).toBeDefined();
    schema.parse(e.data);
  }
  const text = events.filter((e) => e.event === "text").map((e) => (e.data as { delta: string }).delta).join("");
  const cards = events.filter((e) => e.event === "card").map((e) => Card.parse((e.data as { card: unknown }).card));
  const last = events.at(-1)!;
  expect(last.event).toBe("done");
  return { text, cards, done: last.data as { messageId: string; scripted?: boolean } };
}

const cardPayload = (c: Card) => { const { id: _id, ...rest } = c; return rest; };
/** Числа карточки (кроме id), которых нет ни в результатах инструментов, ни в тексте пользователя. */
function cardUngrounded(c: Card, message: string, ...sources: unknown[]): number[] {
  const allowed = collectNumbers(sources);
  extractNumbers(message).forEach((n) => allowed.add(n));
  return [...collectNumbers(cardPayload(c))].filter((n) => !allowed.has(n));
}

const SID = "s-test";
const scenario: { message: string; action?: CardAction; expect: Card["type"][] }[] = [
  { message: "кофейня с собой на Чиланзаре, $10 000, аренда до $700", expect: ["parsed", "shortlist"] },
  { message: "расскажи про EVOS", action: { kind: "open_place", payload: { placeId: fx.EVOS_PLACE_ID } }, expect: ["place"] },
  { message: "хочу замерить поток", expect: ["measure_offer"] },
  { message: "", action: { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, days: 7 } }, expect: ["measure_result"] },
  { message: "паспорт: Катортол, 12, 48 м², свободно с 2027-01-01", expect: ["passport"] },
];

const fixturesEverything = [fx.shortlistCoffeeChilonzor, fx.places, fx.measurementDemoEvos, fx.measureOptions, fx.passportKatortol];

function recordingData(): { ds: () => DataSource; results: unknown[] } {
  const inner = createFixturesSource();
  const results: unknown[] = [];
  const wrapped = new Proxy(inner, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv);
      if (typeof v !== "function") return v;
      return async (...args: unknown[]) => { const r = await (v as (...a: unknown[]) => Promise<unknown>).apply(target, args); results.push(r); return r; };
    },
  });
  return { ds: () => wrapped, results };
}

// ---- мок Anthropic: ведёт сценарий инструментами и пишет текст по их результатам ----
function mockLlm(): LlmClient & { calls: number } {
  const planFor = (user: string): { name: string; input: unknown }[] => {
    if (user.includes("open_place")) return [{ name: "get_place", input: { placeId: fx.EVOS_PLACE_ID, format: "coffee" } }];
    if (user.includes("order_measure")) return [{ name: "get_measurement", input: { measurementId: fx.measurementDemoEvos.measurementId } }];
    if (/паспорт/.test(user)) return [{ name: "start_passport", input: { address: "Катортол, 12", areaM2: 48, freeFrom: "2027-01-01" } }];
    if (/замерить/.test(user)) return [{ name: "offer_measurement", input: { placeId: fx.EVOS_PLACE_ID } }];
    return [{ name: "parse_request", input: { text: user } }, { name: "find_shortlist", input: { format: "coffee", districts: ["Chilonzor"], rentMaxUsd: 700 } }];
  };
  const textFor = (name: string, r: any): string => { // eslint-disable-line @typescript-eslint/no-explicit-any
    switch (name) {
      case "find_shortlist": return `Нашёл ${r.places.length} адреса, лучший имеет скор ${r.places[0].score}.`;
      case "get_place": return `У адреса скор ${r.score}, жителей рядом около ${r.sections[0].facts[0].value}.`;
      case "offer_measurement": return `Есть ${r.options.length} срока замера.`;
      case "get_measurement": return `В будни проходит около ${r.kpis[0].value} человек, пик ${r.kpis[2].value}.`;
      default: return `Паспорт на ${r.passport.areaM2} м² готов.`;
    }
  };
  const client = {
    calls: 0,
    messages: {
      async create(body: Anthropic.MessageCreateParamsNonStreaming) {
        client.calls++;
        const msgs = body.messages;
        const lastPlain = [...msgs].reverse().find((m) => typeof m.content === "string" && m.role === "user")!;
        const turnStart = msgs.lastIndexOf(lastPlain);
        const done = msgs.slice(turnStart + 1).flatMap((m) => (m.role === "assistant" && Array.isArray(m.content) ? m.content.filter((b) => b.type === "tool_use") : []));
        const plan = planFor(lastPlain.content as string);
        if (done.length < plan.length) {
          const p = plan[done.length]!;
          return { id: "m", type: "message", role: "assistant", model: body.model, stop_reason: "tool_use", stop_sequence: null, usage: {}, content: [{ type: "tool_use", id: `tu${done.length}`, name: p.name, input: p.input }] } as unknown as Anthropic.Message;
        }
        const lastResult = msgs.at(-1)!.content as Anthropic.ToolResultBlockParam[];
        const text = textFor(plan.at(-1)!.name, JSON.parse(lastResult[0]!.content as string));
        return { id: "m", type: "message", role: "assistant", model: body.model, stop_reason: "end_turn", stop_sequence: null, usage: {}, content: [{ type: "text", text }] } as unknown as Anthropic.Message;
      },
    },
  };
  return client;
}

function mkDeps(over: Partial<ChatDeps> & { data?: () => DataSource } = {}): ChatDeps {
  let n = 0;
  return { llm: null, data: () => createFixturesSource(), store: createMemoryStore(), newId: () => `id-${++n}`, timeoutMs: 200, ...over };
}

const post = (deps: ChatDeps, body: Record<string, unknown>) =>
  handleChat(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify(body) }), deps);

describe("сценарий v7: scripted (нет ключа)", () => {
  it("5 запросов: события валидны, цифры из фикстур, scripted: true", async () => {
    const deps = mkDeps();
    for (const step of scenario) {
      const { text, cards, done } = validate(await readSse(await post(deps, { sessionId: SID, message: step.message, action: step.action })));
      expect(cards.map((c) => c.type)).toEqual(step.expect);
      expect(done.scripted).toBe(true);
      expect(ungroundedNumbers(text, fixturesEverything)).toEqual([]);
      for (const c of cards) expect(cardUngrounded(c, step.message, fixturesEverything)).toEqual([]);
    }
  });

  it("последовательный сценарий без кнопок идёт по шагам, а контроль EVOS сходится", async () => {
    const deps = mkDeps();
    const types: string[] = [];
    for (const message of ["кофейня на Чиланзаре", "первый адрес", "дальше", "дальше", "дальше"]) {
      const { cards } = validate(await readSse(await post(deps, { sessionId: "seq", message })));
      types.push(...cards.map((c) => c.type));
    }
    expect(types).toEqual(["parsed", "shortlist", "place", "measure_offer", "measure_result", "passport"]);
  });

  it("карточка замера: демо, будни ≈ 9 840", async () => {
    const deps = mkDeps();
    const { cards } = validate(await readSse(await post(deps, { sessionId: "m", message: "", action: { kind: "order_measure", payload: {} } })));
    const c = cards[0]!;
    if (c.type !== "measure_result") throw new Error("expected measure_result");
    expect(c.summary.demo).toBe(true);
    expect(c.summary.passersWeekday.value).toBe(9840);
  });
});

describe("сценарий v7: Claude с tool use (мок Anthropic)", () => {
  it("5 запросов: цифры текста и карточек есть в результатах инструментов, нет scripted", async () => {
    const rec = recordingData();
    const llm = mockLlm();
    const deps = mkDeps({ llm, data: rec.ds });
    for (const step of scenario) {
      const before = rec.results.length;
      const { text, cards, done } = validate(await readSse(await post(deps, { sessionId: SID, message: step.message, action: step.action })));
      expect(done.scripted).toBeUndefined();
      expect(cards.map((c) => c.type)).toEqual(step.expect);
      const results = rec.results.slice(before);
      // parse_request не ходит в DataSource: его результат — поля из запроса
      const withParse = step.expect.includes("parsed") ? [...results, await parseRequest(step.message)] : results;
      expect(ungroundedNumbers(text, withParse, step.message)).toEqual([]);
      for (const c of cards) expect(cardUngrounded(c, step.message, withParse)).toEqual([]);
    }
    expect(llm.calls).toBeGreaterThan(5);
  });

  it("выдуманная цифра в тексте Claude заменяется шаблоном по карточкам", async () => {
    const llm = mockLlm();
    const orig = llm.messages.create.bind(llm.messages);
    llm.messages.create = async (b) => {
      const r = await orig(b);
      return r.stop_reason === "end_turn" ? { ...r, content: [{ type: "text", text: "Здесь 12345 человек.", citations: null }] } as Anthropic.Message : r;
    };
    const { text } = validate(await readSse(await post(mkDeps({ llm }), { sessionId: "g", message: "", action: { kind: "open_place", payload: {} } })));
    expect(text).not.toContain("12345");
    expect(extractNumbers(text).every((n) => collectNumbers(fx.places).has(n))).toBe(true);
  });

  it("таймаут и сетевая ошибка → scripted", async () => {
    const hang: LlmClient = { messages: { create: () => new Promise(() => {}) } };
    const boom: LlmClient = { messages: { create: async () => { throw new Error("ECONNRESET"); } } };
    for (const llm of [hang, boom]) {
      const { done, cards } = validate(await readSse(await post(mkDeps({ llm, timeoutMs: 50 }), { sessionId: "t", message: "кофейня" })));
      expect(done.scripted).toBe(true);
      expect(cards.map((c) => c.type)).toEqual(["parsed", "shortlist"]);
    }
  });
});

describe("роуты", () => {
  it("history отдаёт сообщения по схеме", async () => {
    const deps = mkDeps();
    await readSse(await post(deps, { sessionId: "h", message: "кофейня" }));
    const res = await handleHistory(new Request("http://x/api/chat/history?sessionId=h"), deps);
    const body = ChatHistoryResponse.parse(await res.json());
    expect(body.messages.map((m) => m.role)).toEqual(["user", "bot"]);
    expect(body.messages[1]!.cards.length).toBe(2);
    expect((await handleHistory(new Request("http://x/api/chat/history"), deps)).status).toBe(400);
  });

  it("некорректное тело → 400", async () => {
    const res = await post(mkDeps(), { sessionId: "x", message: "  " } as Partial<ChatRequest>);
    expect(res.status).toBe(400);
  });

  it("parse: разбирает сценарий и не выдумывает координаты", async () => {
    const r = await parseRequest("кофейня с собой на Чиланзаре, $10 000, аренда до $700");
    const by = Object.fromEntries(r.fields.map((f) => [f.key, f.value]));
    expect(by).toMatchObject({ format: "coffee", districts: ["Chilonzor"], budget_usd: 10000, rent_max_usd: 700, seating: "takeaway" });
    expect(r.missing).toEqual([]);
    expect(r.fields.every((f) => !f.confirmed)).toBe(true);
  });

  it("parse: нет района и геокодер ничего не нашёл → вопрос", async () => {
    const r = await parseRequest("аптека рядом с Неведомой улицей", "ru", async () => null);
    expect(r.missing.map((q) => q.key)).toEqual(["districts"]);
    expect(r.fields.find((f) => f.key === "districts")).toBeUndefined();
    const r2 = await parseRequest("аптека рядом с метро Чилонзор", "ru", async () => ({ displayName: "x", district: "Chilonzor tumani" }));
    expect(r2.fields.find((f) => f.key === "districts")?.value).toEqual(["Chilonzor"]);
    const r3 = await parseRequest("что-нибудь открыть");
    expect(r3.missing.map((q) => q.key)).toEqual(["format", "districts"]);
  });

  it("POST /api/requests/parse", async () => {
    const res = await handleParse(new Request("http://x/api/requests/parse", { method: "POST", body: JSON.stringify({ text: "лаваш, Юнусабад" }) }), { geocode: undefined });
    expect(res.status).toBe(200);
    expect((await res.json()).fields).toHaveLength(2);
    expect((await handleParse(new Request("http://x/p", { method: "POST", body: "{}" }))).status).toBe(400);
  });
});

describe("haiku: короткая строка только из переданных чисел", () => {
  const reply = (text: string): LlmClient => ({ messages: { create: async () => ({ content: [{ type: "text", text }] }) as unknown as Anthropic.Message } });
  const evos = fx.places.find((p) => p.placeId === fx.EVOS_PLACE_ID)!;
  it("принимает строку с числами из данных и отбрасывает выдуманные", async () => {
    expect(await haikuVerdict(reply(`Скор ${evos.score}, живой угол.`), evos, "ru")).toContain(String(evos.score));
    expect(await haikuVerdict(reply("Скор 99 из 100."), evos, "ru")).toBeUndefined();
  });
});
