// Чат docs/09: интервью по слотам → анализ. Каждое SSE-событие проходит zod; каждая цифра текста и карточек — из данных.
import { describe, expect, it } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { Card, ChatEventSchemas, ChatHistoryResponse, type CardAction, type ChatRequest, type ChatSlotsEvent, type Slots } from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import { createFixturesSource } from "@/lib/data/fixtures";
import type { DataSource } from "@/lib/data";
import { handleChat, handleHistory, handleParse } from "./handler";
import { modelVerdict, type LlmClient } from "./live";
import { collectNumbers, extractNumbers, ungroundedNumbers } from "./numbers";
import { parseRequest, type Geocoder } from "./parse";
import { extractRules } from "./interview";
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
  const slots = events.find((e) => e.event === "slots")?.data as ChatSlotsEvent;
  expect(slots).toBeDefined();
  const last = events.at(-1)!;
  expect(last.event).toBe("done");
  return { text, cards, slots, done: last.data as { messageId: string; scripted?: boolean } };
}

const cardPayload = (c: Card) => { const { id: _id, ...rest } = c; return rest; };
function cardUngrounded(c: Card, message: string, ...sources: unknown[]): number[] {
  const allowed = collectNumbers(sources);
  extractNumbers(message).forEach((n) => allowed.add(n));
  if (c.type === "question") return []; // чипсы — словарь и даты, не данные
  return [...collectNumbers(cardPayload(c))].filter((n) => !allowed.has(n));
}

/** DataSource, который запоминает все свои ответы: это и есть «результаты инструментов». */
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

const evosGeo: Geocoder = async () => ({ displayName: "Katortol 12", lat: 41.27941, lon: 69.19804 });

function mkDeps(over: Partial<ChatDeps> = {}): ChatDeps {
  let n = 0;
  const ds = createFixturesSource(); // один на «процесс», как getData()
  return { llm: null, data: () => ds, store: createMemoryStore(), newId: () => `id-${++n}`, timeoutMs: 300, geocode: evosGeo, ...over };
}

/** Клиент чата, как фронт: хранит слоты и шлёт обратно. */
function client(deps: ChatDeps, sessionId: string, lang: "ru" | "uz" = "ru") {
  let slots: Slots = {};
  return {
    async send(message: string, action?: CardAction) {
      const r = validate(await readSse(await handleChat(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify({ sessionId, message, action, slots, lang }) }), deps)));
      slots = r.slots.slots;
      return r;
    },
    answer(card: Card | undefined, pick = 0) {
      if (card?.type !== "question") throw new Error(`expected question, got ${card?.type}`);
      return this.send(card.options[pick]!.label, { kind: "answer", payload: { slot: card.slot, value: card.options[pick]!.value } });
    },
  };
}

describe("интервью без модели (фолбэк = демо)", () => {
  it("полный запрос сразу → «Понял так» + шорт-лист, цифры только из данных", async () => {
    const rec = recordingData();
    const c = client(mkDeps({ data: rec.ds }), "full");
    const msg = "кофейня с собой на Чиланзаре, аренда до $700";
    const r = await c.send(msg);
    expect(r.cards.map((x) => x.type)).toEqual(["parsed", "shortlist"]);
    expect(r.slots.phase).toBe("analyze");
    expect(r.done.scripted).toBe(true);
    const sl = r.cards[1]!;
    if (sl.type !== "shortlist") throw new Error();
    expect(sl.places.map((p) => p.score)).toEqual([76, 75, 75, 74]);
    expect(ungroundedNumbers(r.text, rec.results, msg)).toEqual([]);
    for (const card of r.cards) expect(cardUngrounded(card, msg, rec.results)).toEqual([]);
  });

  it("по одному вопросу, прогресс растёт, не больше 4 вопросов", async () => {
    const c = client(mkDeps(), "ask");
    let r = await c.send("хочу открыть своё дело");
    expect(r.cards.map((x) => x.type)).toEqual(["question"]);
    expect(r.cards[0]!.type === "question" && r.cards[0]!.slot).toBe("format");
    expect(r.slots).toMatchObject({ phase: "collect", filled: 0, total: 4 });
    r = await c.answer(r.cards[0]);
    expect(r.cards[0]!.type === "question" && r.cards[0]!.slot).toBe("area");
    expect(r.slots.filled).toBe(1);
    r = await c.answer(r.cards[0], 3); // «Не знаю, подберите»
    expect(r.cards[0]!.type === "question" && r.cards[0]!.slot).toBe("rentBudget");
    r = await c.answer(r.cards[0], 1); // $500–800
    expect(r.cards.map((x) => x.type)).toEqual(["parsed", "shortlist"]);
    expect(r.slots.phase).toBe("analyze");
    expect(r.slots.slots).toMatchObject({ format: "coffee", area: "any", rentBudget: { minUsd: 500, maxUsd: 800 } });
  });

  it("«Хватит, покажи» → анализ с тем, что есть", async () => {
    const c = client(mkDeps(), "stop");
    const r1 = await c.send("аптека");
    expect(r1.cards[0]!.type).toBe("question");
    const r2 = await c.send("", { kind: "show_results", payload: {} });
    expect(r2.cards.map((x) => x.type)).toEqual(["parsed", "shortlist"]);
  });

  it("салон красоты — формат не считаем: честно и переспросить", async () => {
    const r = await client(mkDeps(), "other").send("салон красоты на Юнусабаде");
    const q = r.cards[0]!;
    expect(q.type === "question" && q.slot).toBe("format");
    expect(q.type === "question" && q.options.some((o) => o.value === "other")).toBe(false);
  });

  it("формат: один названный — главнее прежнего, несколько — с учётом «не X»", () => {
    expect(extractRules("а ресторан?", { format: "coffee" }).format).toBe("other");
    expect(extractRules("а если аптека", { format: "coffee" }).format).toBe("pharmacy");
    expect(extractRules("не кофейня, а аптека", {}).format).toBe("pharmacy");
    expect(extractRules("не кофейня, а аптека", { format: "coffee" }).format).toBe("pharmacy");
    expect(extractRules("кофейня или аптека", { format: "lavash" }).format).toBe("lavash"); // два варианта — не гадаем
    expect(extractRules("кофейня или аптека", {}).format).toBe("coffee");
  });

  it("салона нет среди кнопок формата: не предлагаем то, что не считаем", async () => {
    const r = await client(mkDeps(), "chips").send("хочу открыть своё дело");
    const q = r.cards[0]!;
    if (q.type !== "question") throw new Error(q.type);
    expect(q.options.map((o) => o.label)).not.toContain("Салон красоты");
    expect(q.options.filter((o) => o.value === "other")).toHaveLength(1);
  });

  it("после результата «ресторан у метро Ойбек» — новый запрос (формат other, Миробад), а не старая карточка", async () => {
    const asked: string[] = [];
    const geocode: Geocoder = async (q) => {
      asked.push(q);
      return /ойбек/i.test(q) ? { displayName: "Oybek metrosi, Mirobod Tumani, Toshkent", district: "Mirobod Tumani", lat: 41.296, lon: 69.27 } : null;
    };
    const c = client(mkDeps({ geocode }), "oybek");
    const r1 = await c.send("кофейня на Чиланзаре, аренда до $700");
    expect(r1.cards.map((x) => x.type)).toEqual(["parsed", "shortlist"]);
    const r2 = await c.send("Хочу открыть ресторан в районе метро ойбек");
    // «Метро Ойбек» — из своей таблицы ориентиров (QA 20.12, M3): район без Nominatim, подпись по-русски.
    expect(r2.text).toContain("Мирабадский район");
    expect(r2.cards.map((x) => x.type)).not.toContain("place");
    const q = r2.cards[0]!;
    if (q.type !== "question") throw new Error(q.type);
    expect(q.slot).toBe("format");
    expect(q.text).toBe("Пока считаем кофейни, фастфуд, минимаркеты и аптеки. Какой из них ближе?");
    expect(r2.slots.slots).toMatchObject({ format: "other", area: ["Mirobod"] });
  });

  it("первое сообщение «ресторан в районе метро ойбек» — район из ориентира, без «не нашёл адрес»", async () => {
    const geocode: Geocoder = async (q) => /ойбек/i.test(q) ? { displayName: "Oybek metrosi", district: "Mirobod Tumani", lat: 41.296, lon: 69.27 } : null;
    const r = await client(mkDeps({ geocode }), "oybek-fresh").send("Хочу открыть ресторан в районе метро ойбек");
    const q = r.cards[0]!;
    expect(q.type === "question" && q.slot).toBe("format");
    expect(r.slots.slots).toMatchObject({ format: "other", area: ["Mirobod"] });
    expect(r.slots.slots.mode ?? "pick").toBe("pick");
  });

  it("v7 дальше: место → предложение замера с ценами → дата кнопкой → перемотка → результат", async () => {
    const c = client(mkDeps(), "v7");
    await c.send("кофейня на Чиланзаре, аренда до $700");
    let r = await c.send("", { kind: "open_place", payload: { placeId: fx.EVOS_PLACE_ID } });
    expect(r.cards.map((x) => x.type)).toEqual(["place"]);
    r = await c.send("хочу замерить поток");
    const offer = r.cards[0]!;
    if (offer.type !== "measure_offer") throw new Error(offer.type);
    expect(offer.options.map((o) => o.price.value)).toEqual([40, 65, 164]);
    r = await c.send("", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, days: 7 } });
    expect(r.cards[0]!.type === "question" && r.cards[0]!.slot).toBe("startDate");
    r = await c.answer(r.cards[0]);
    expect(r.cards[0]!.type === "question" && r.cards[0]!.slot).toBe("simulate");
    r = await c.answer(r.cards[0]);
    const res = r.cards[0]!;
    if (res.type !== "measure_result") throw new Error(res.type);
    expect(res.summary.demo).toBe(true);
    expect(Number(res.summary.passersWeekday.value)).toBeGreaterThan(1000);
  });

  it("арендодатель: адрес → геокодер → паспорт с фактами вокруг и 4 форматами", async () => {
    const c = client(mkDeps(), "ll");
    let r = await c.send("сдаю помещение 48 м², свободно с 2027-01-01");
    expect(r.cards[0]!.type === "question" && r.cards[0]!.slot).toBe("address");
    r = await c.send("Катортол, 12");
    const p = r.cards[0]!;
    if (p.type !== "passport") throw new Error(p.type);
    expect(p.passport.areaM2).toBe(48);
    expect(p.passport.facts.length).toBeGreaterThan(2);
  });

  it("мой адрес: геокодер не нашёл → переспросить, не выдумывать", async () => {
    const c = client(mkDeps({ geocode: async () => null }), "addr");
    const r = await c.send("аптека, мой адрес улица Неведомая 1");
    const q = r.cards[0]!;
    expect(q.type === "question" && q.slot).toBe("address");
    expect(r.slots.slots.point).toBeUndefined();
  });

  it("uz: вопросы и карточки на узбекском", async () => {
    const r = await client(mkDeps(), "uz", "uz").send("salom");
    const q = r.cards[0]!;
    expect(q.type === "question" && q.text).toBe("Qanday biznes ochyapsiz?");
    const r2 = await client(mkDeps(), "uz2", "uz").send("qahvaxona Chilonzor, ijara $700");
    const sl = r2.cards[1]!;
    expect(sl.type === "shortlist" && sl.places[1]!.title).toMatch(/yonida|markazi/);
  });
});

// ---- мок Anthropic ----
function mockLlm(opts: { say?: string } = {}): LlmClient & { calls: string[] } {
  const msg = (content: unknown[], stop = "end_turn") => ({ id: "m", type: "message", role: "assistant", model: "x", stop_reason: stop, stop_sequence: null, usage: {}, content }) as unknown as Anthropic.Message;
  const c = {
    calls: [] as string[],
    messages: {
      async create(body: Anthropic.MessageCreateParamsNonStreaming) {
        c.calls.push(body.model);
        if (body.tool_choice) {
          const text = String(body.messages[0]!.content);
          const input: Record<string, unknown> = {};
          if (/кофе/i.test(text)) input.format = "coffee";
          if (/чиланзар/i.test(text)) input.districts = ["Chilonzor"];
          if (/700/.test(text)) input.rent_max_usd = 700;
          if (/9999/.test(text)) input.rent_max_usd = 1234; // выдуманное число — должно отброситься
          return msg([{ type: "tool_use", id: "t", name: "set_slots", input }], "tool_use");
        }
        if (body.tools) {
          const toolMsgs = body.messages.filter((m) => m.role === "user" && Array.isArray(m.content));
          if (!toolMsgs.length) return msg([{ type: "tool_use", id: "g", name: "get_place", input: { placeId: "cell-C01331", format: "coffee" } }], "tool_use");
          return msg([{ type: "text", text: "Вот второй адрес." }]);
        }
        return msg([{ type: "text", text: opts.say ?? "Лучший вариант — EVOS Chilanzar." }]);
      },
    },
  };
  return c;
}

describe("с моделью (мок): Haiku собирает слоты, Sonnet пишет текст", () => {
  it("свободный текст → слоты через Haiku, текст тоже Haiku, done без scripted", async () => {
    const llm = mockLlm();
    const c = client(mkDeps({ llm }), "live");
    const r = await c.send("хочу кофе где-нибудь на Чиланзаре, плачу 700 в месяц");
    expect(r.cards.map((x) => x.type)).toEqual(["parsed", "shortlist"]);
    expect(r.text).toBe("Лучший вариант — EVOS Chilanzar.");
    expect(r.done.scripted).toBeUndefined();
    expect(llm.calls).toContain("claude-haiku-5-5");
    expect(llm.calls).not.toContain("claude-sonnet-5-5");
  });

  it("Haiku не может вписать число, которого нет в тексте", async () => {
    const r = await client(mkDeps({ llm: mockLlm() }), "g1").send("кофейня на Чиланзаре 9999");
    expect(r.slots.slots.rentBudget?.maxUsd).not.toBe(1234);
  });

  it("выдуманная цифра у Sonnet → остаётся шаблонный текст", async () => {
    const r = await client(mkDeps({ llm: mockLlm({ say: "Тут 12345 прохожих." }) }), "g2").send("кофейня на Чиланзаре, аренда до $700");
    expect(r.text).not.toContain("12345");
  });

  it("deep → Sonnet, Opus не вызывается", async () => {
    const llm = mockLlm();
    const deps = mkDeps({ llm });
    await readSse(await handleChat(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify({ sessionId: "d", message: "кофейня на Чиланзаре, аренда до $700", deep: true }) }), deps));
    expect(llm.calls).toContain("claude-sonnet-5-5");
    expect(llm.calls).not.toContain("claude-opus-5-5");
  });

  it("после результата свободный вопрос → Haiku с инструментами", async () => {
    const llm = mockLlm();
    const c = client(mkDeps({ llm }), "ff");
    await c.send("кофейня на Чиланзаре, аренда до $700");
    const r = await c.send("а что со вторым?");
    expect(r.cards.map((x) => x.type)).toEqual(["place"]);
    expect(r.text).toBe("Вот второй адрес.");
  });

  it("таймаут и сетевая ошибка → ответ правил, scripted", async () => {
    const hang: LlmClient = { messages: { create: () => new Promise(() => {}) } };
    const boom: LlmClient = { messages: { create: async () => { throw new Error("ECONNRESET"); } } };
    for (const llm of [hang, boom]) {
      const r = await client(mkDeps({ llm, timeoutMs: 50 }), "t").send("кофейня на Чиланзаре, аренда до $700");
      expect(r.done.scripted).toBe(true);
      expect(r.cards.map((x) => x.type)).toEqual(["parsed", "shortlist"]);
    }
  });
});

describe("роуты", () => {
  it("history отдаёт сообщения по схеме", async () => {
    const deps = mkDeps();
    await client(deps, "h").send("кофейня на Чиланзаре, аренда до $700");
    const res = await handleHistory(new Request("http://x/api/chat/history?sessionId=h"), deps);
    const body = ChatHistoryResponse.parse(await res.json());
    expect(body.messages.map((m) => m.role)).toEqual(["user", "bot"]);
    expect(body.messages[1]!.cards.length).toBe(2);
    expect((await handleHistory(new Request("http://x/api/chat/history"), deps)).status).toBe(400);
  });

  it("некорректное тело → 400", async () => {
    const res = await handleChat(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify({ sessionId: "x" } as Partial<ChatRequest>) }), mkDeps());
    expect(res.status).toBe(400);
  });

  it("parse: разбирает запрос и не выдумывает координаты", async () => {
    const r = await parseRequest("кофейня с собой на Чиланзаре, $10 000, аренда до $700");
    const by = Object.fromEntries(r.fields.map((f) => [f.key, f.value]));
    expect(by).toMatchObject({ format: "coffee", districts: ["Chilonzor"], budget_usd: 10000, rent_max_usd: 700, seating: "takeaway" });
    const r2 = await parseRequest("аптека рядом с Неведомой улицей", "ru", async () => null);
    expect(r2.missing.map((q) => q.key)).toEqual(["districts"]);
  });

  it("POST /api/requests/parse", async () => {
    const res = await handleParse(new Request("http://x/api/requests/parse", { method: "POST", body: JSON.stringify({ text: "лаваш, Юнусабад" }) }), { geocode: undefined });
    expect(res.status).toBe(200);
    expect((await res.json()).fields).toHaveLength(2);
    expect((await handleParse(new Request("http://x/p", { method: "POST", body: "{}" }))).status).toBe(400);
  });
});

describe("verdict одной строкой только из чисел места", () => {
  const reply = (text: string): LlmClient => ({ messages: { create: async () => ({ content: [{ type: "text", text }] }) as unknown as Anthropic.Message } });
  const evos = fx.places.find((p) => p.placeId === fx.EVOS_PLACE_ID)!;
  it("принимает строку с числами из данных и отбрасывает выдуманные", async () => {
    expect(await modelVerdict(reply(`Скор ${evos.score}, живой угол.`), evos, "ru")).toContain(String(evos.score));
    expect(await modelVerdict(reply("Скор 99 из 100."), evos, "ru")).toBeUndefined();
  });
});
