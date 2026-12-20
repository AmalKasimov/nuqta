// Аудит 20.12 (docs/audit-2026-12-20.md): P0 #3, #4, #7 (чат) и P2 #16–#25. Каждый пункт — проверка поведения.
import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Card, type CardAction, type ChatContext, type Format, type Slots } from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import { createFixturesSource } from "@/lib/data/fixtures";
import type { DataSource } from "@/lib/data";
import { flowTurn, type FlowCtx } from "./flow";
import { handleChat } from "./handler";
import { questionCard } from "./interview";
import { composeLive, freshCards, haikuSlots, historyNumbers, liveTurn, newProgress, type LlmClient } from "./live";
import { whyText } from "./narrate";
import { orderOnce, orderProblem, realDate } from "./order";
import { detectMoney } from "./parse";
import { systemPrompt } from "./prompts/system";
import { applyProfileAnswer, businessProfileCard, offerMeasurement, profileValue, SALES_INTENT, UNKNOWN } from "./sales";
import { createMemoryStore, type StoredMessage } from "./store";
import { DONT_KNOW_RE, normApostrophes, plainText, WHY_RE } from "./text";
import { PRICE_RE } from "./prompts/lexicon";
import { initialThreadSlots, saveThreadSlots } from "./threadSlots";
import { labelHours, runTool, type ToolDeps } from "./tools";
import type { ChatDeps } from "./turn";
import { extractRules, namedFormats } from "./interview";

const TODAY = new Date("2026-12-20T09:00:00Z");
type Ev = { event: string; data: unknown };
async function sse(res: Response): Promise<Ev[]> {
  return (await res.text()).split("\n\n").filter(Boolean).map((f) => {
    const [e, d] = f.split("\n");
    return { event: e!.replace("event: ", ""), data: JSON.parse(d!.replace("data: ", "")) as unknown };
  });
}
const cardsOf = (ev: Ev[]) => ev.filter((e) => e.event === "card").map((e) => Card.parse((e.data as { card: unknown }).card));
const textOf = (ev: Ev[]) => ev.filter((e) => e.event === "text").map((e) => (e.data as { delta: string }).delta).join("");
const slotsOf = (ev: Ev[]) => (ev.find((e) => e.event === "slots")!.data as { slots: Slots }).slots;
const msg = (content: unknown[], stop = "end_turn") => ({ stop_reason: stop, content, usage: {} }) as unknown as Anthropic.Message;

/** DataSource-шпион: какие форматы спрашивали у getPlace и сколько getPlace шло одновременно. */
function spyData(delayMs = 0) {
  const inner = createFixturesSource();
  const formats: (Format | undefined)[] = [];
  let live = 0;
  let maxLive = 0;
  const ds: DataSource = new Proxy(inner, {
    get(target, prop, recv) {
      const v = Reflect.get(target, prop, recv) as unknown;
      if (prop !== "getPlace" || typeof v !== "function") return v;
      return async (id: string, format?: Format, lang?: "ru" | "uz") => {
        formats.push(format);
        live++;
        maxLive = Math.max(maxLive, live);
        if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
        try { return await inner.getPlace(id, format, lang); } finally { live--; }
      };
    },
  });
  return { ds, formats, get maxLive() { return maxLive; } };
}

function deps(over: Partial<ChatDeps> = {}): ChatDeps {
  let n = 0;
  const ds = createFixturesSource();
  return { llm: null, data: () => ds, store: createMemoryStore(), newId: () => `id-${++n}`, timeoutMs: 300, geocode: async () => ({ displayName: "x", lat: 41.27941, lon: 69.19804 }), ...over };
}
const post = (d: ChatDeps, body: Record<string, unknown>) =>
  handleChat(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify({ sessionId: "s", ...body }) }), d).then(sse);

/** Диалог через flowTurn, как фронт: история + слоты между ходами. */
function flowChat(opts: { context?: ChatContext; data?: DataSource; sessionId?: string } = {}) {
  const data = opts.data ?? createFixturesSource();
  const history: StoredMessage[] = [];
  let slots: Slots = {};
  let n = 0;
  const turn = async (message: string, action?: CardAction) => {
    const ctx: FlowCtx = { data, sessionId: opts.sessionId ?? "a-t", lang: "ru", newId: () => `id${++n}`, today: TODAY, history: [...history], ...(opts.context ? { context: opts.context } : {}) };
    const r = await flowTurn(ctx, message, action, slots);
    slots = r.slots.slots;
    history.push({ id: `u${n}`, role: "user", text: message, cards: [], createdAt: "" });
    history.push({ id: `b${n}`, role: "bot", text: r.text, cards: r.cards, createdAt: "" });
    return r;
  };
  const q = (cards: Card[]) => cards.find((c) => c.type === "question") as Extract<Card, { type: "question" }> | undefined;
  return { turn, q, history, data, get slots() { return slots; }, set slots(v: Slots) { slots = v; } };
}

beforeEach(() => { vi.stubEnv("DEMO_NOW", TODAY.toISOString()); });
afterEach(() => { vi.unstubAllEnvs(); });

// ── P0 #3: формат места ─────────────────────────────────────────────────────────────────────────────────
describe("#3 чат места считает под формат треда, не под кофейню", () => {
  it("system prompt называет формат треда; без формата — велит спросить", () => {
    expect(systemPrompt("ru", {}, { placeId: "p", format: "pharmacy" })).toContain("format=pharmacy");
    expect(systemPrompt("ru", { format: "lavash" })).toContain("format=lavash");
    expect(systemPrompt("ru", {})).toMatch(/Формат бизнеса неизвестен/);
  });

  it("get_place без format берёт формат диалога; формата нет — ошибка для модели, а не кофейня", async () => {
    const spy = spyData();
    const base: ToolDeps = { data: spy.ds, sessionId: "s", lang: "ru", newId: () => "x" };
    await runTool("get_place", { placeId: fx.EVOS_PLACE_ID }, { ...base, format: "pharmacy" });
    expect(spy.formats).toEqual(["pharmacy"]);
    await expect(runTool("get_place", { placeId: fx.EVOS_PLACE_ID }, base)).rejects.toThrow(/format unknown/);
    await expect(runTool("compare", { ids: [fx.EVOS_PLACE_ID, "cell-C01331"] }, base)).rejects.toThrow(/format unknown/);
  });

  it("тред лаваша без модели: место под лаваш; тред без формата — сначала вопрос формата", async () => {
    const spy = spyData();
    const d = deps({ data: () => spy.ds });
    let ev = await post(d, { message: "как вам место?", threadId: "th-l", context: { placeId: fx.EVOS_PLACE_ID, format: "lavash" } });
    expect(spy.formats.filter(Boolean).every((f) => f === "lavash")).toBe(true);
    expect(spy.formats).toContain("lavash");
    expect(slotsOf(ev).format).toBe("lavash");

    const c = flowChat({ context: { placeId: fx.EVOS_PLACE_ID } });
    const r = await c.turn("как вам место?");
    expect(c.q(r.cards)?.slot).toBe("format");
    const r2 = await c.turn("Аптека", { kind: "answer", payload: { slot: "format", value: "pharmacy" } });
    const pl = r2.cards.find((x) => x.type === "place");
    expect(pl?.type === "place" && pl.place.placeId).toBe(fx.EVOS_PLACE_ID);
    expect(c.slots.format).toBe("pharmacy");
    ev = await post(d, { message: "ещё раз", threadId: "th-l" });
    expect(ev.at(-1)!.event).toBe("done");
  });

  it("старый тред без формата берёт формат из context клиента", async () => {
    const spy = spyData();
    const store = createMemoryStore();
    await store.createThread({ threadId: "th-old", sessionId: "s", placeId: fx.EVOS_PLACE_ID, title: "EVOS", createdAt: "", updatedAt: "" });
    await post(deps({ data: () => spy.ds, store }), { message: "как вам?", threadId: "th-old", context: { placeId: fx.EVOS_PLACE_ID, format: "minimarket" } });
    expect(spy.formats).toContain("minimarket");
    expect(spy.formats).not.toContain("coffee");
  });
});

// ── P0 #4: профиль в чате места не зацикливается ─────────────────────────────────────────────────────────
describe("#4 слоты треда ходят между ходами", () => {
  it("initial/save: формат треда + сохранённый профиль, мусор в хранилище не ломает", () => {
    const m = new Map<string, string>();
    const kv = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(initialThreadSlots("T1", "lavash", kv)).toEqual({ format: "lavash" });
    saveThreadSlots("T1", { format: "lavash", profile: { concept: "own" } }, kv);
    expect(initialThreadSlots("t1", "coffee", kv)).toEqual({ format: "lavash", profile: { concept: "own" } });
    m.set("nuqta.thread.slots.t2", "{oops");
    expect(initialThreadSlots("t2", undefined, kv)).toEqual({});
    expect(initialThreadSlots("t3", undefined, null)).toEqual({});
  });

  it("SALES_BOT: в чате места с переданными слотами профиль идёт по вопросам 1→5, а не по кругу", async () => {
    vi.stubEnv("SALES_BOT", "1");
    const c = flowChat({ context: { placeId: fx.EVOS_PLACE_ID, format: "coffee" } });
    let r = await c.turn("профиль бизнеса");
    const asked: string[] = [];
    for (let i = 0; i < 6; i++) {
      const qq = c.q(r.cards);
      if (!qq) break;
      asked.push(qq.slot);
      r = await c.turn(qq.options[0]!.label, { kind: "answer", payload: { slot: qq.slot, value: qq.options[0]!.value } });
    }
    expect(asked).toEqual(["profile.concept", "profile.avgCheck", "profile.audience", "profile.peak", "profile.stage"]);
    expect(r.cards.some((x) => x.type === "business_profile")).toBe(true);
  });
});

// ── P0 #7: заказ замера из чата ─────────────────────────────────────────────────────────────────────────
describe("#7 заказ: от 3 дней, без прошлых и несуществующих дат, без дублей", () => {
  it("правила даты и срока", () => {
    expect(realDate("2026-02-30")).toBe(false);
    expect(realDate("2026-12-21")).toBe(true);
    expect(orderProblem(1, "2026-12-21", TODAY)).toBe("minDays");
    expect(orderProblem(2, "2026-12-21", TODAY)).toBe("minDays");
    expect(orderProblem(3, "2026-12-19", TODAY)).toBe("badDate");
    expect(orderProblem(3, "2027-02-30", TODAY)).toBe("badDate");
    // QA 20.12: сегодня (по Ташкенту) — уже нельзя, чипсы начинаются с завтра.
    expect(orderProblem(3, "2026-12-20", TODAY)).toBe("badDate");
    expect(orderProblem(7, "2026-12-21", TODAY)).toBeNull();
  });

  it("кнопки: 1 день и прошлая дата не создают заказ; повтор — тот же заказ", async () => {
    const data = createFixturesSource();
    const spyOrder = vi.spyOn(data, "orderMeasurement");
    const c = flowChat({ data, sessionId: "ord" });
    let r = await c.turn("1 день", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, days: 1, startDate: "2026-12-21" } });
    expect(r.text).toMatch(/Меньше 3 дней/);
    expect(r.cards.map((x) => x.type)).toEqual(["measure_offer"]);
    r = await c.turn("вчера", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, days: 3, startDate: "2026-12-01" } });
    expect(r.text).toMatch(/дата прошла/);
    expect(c.q(r.cards)?.slot).toBe("startDate");
    r = await c.turn("30 февраля", { kind: "answer", payload: { slot: "startDate", value: `2027-02-30|${fx.EVOS_PLACE_ID}|3` } });
    expect(r.text).toMatch(/нет в календаре/);
    expect(spyOrder).not.toHaveBeenCalled();

    const a = await c.turn("3 дня", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, days: 3, startDate: "2026-12-21" } });
    const b = await c.turn("3 дня", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, days: 3, startDate: "2026-12-21" } });
    expect(spyOrder).toHaveBeenCalledTimes(1);
    expect(c.q(a.cards)!.options[0]!.value).toBe(c.q(b.cards)!.options[0]!.value);
    expect(b.text).toMatch(/уже заказан/);
  });

  it("двойной клик одновременно — один заказ", async () => {
    const data = createFixturesSource();
    const spyOrder = vi.spyOn(data, "orderMeasurement");
    const req = { placeId: fx.EVOS_PLACE_ID, days: 3 as const, startDate: "2026-12-22" };
    const [x, y] = await Promise.all([orderOnce(data, "dbl", req), orderOnce(data, "dbl", req)]);
    expect(x.measurementId).toBe(y.measurementId);
    expect(spyOrder).toHaveBeenCalledTimes(1);
  });

  it("инструмент модели: 1 день и прошлое — ошибка; заказ даёт кнопку результата и подтверждение", async () => {
    const td: ToolDeps = { data: createFixturesSource(), sessionId: "tool", lang: "ru", newId: () => "x", today: TODAY };
    await expect(runTool("order_measurement", { placeId: fx.EVOS_PLACE_ID, days: 1, startDate: "2026-12-21" }, td)).rejects.toThrow();
    await expect(runTool("order_measurement", { placeId: fx.EVOS_PLACE_ID, days: 3, startDate: "2026-12-10" }, td)).rejects.toThrow(/прошла/);
    const o = await runTool("order_measurement", { placeId: fx.EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }, td);
    expect(o.cards[0]?.type === "question" && o.cards[0].slot).toBe("simulate");
    expect(o.order).toMatchObject({ days: 7, startDate: "2026-12-21", duplicate: false });
    const again = await runTool("order_measurement", { placeId: fx.EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }, td);
    expect(again.order?.measurementId).toBe(o.order?.measurementId);
    expect(again.result).toMatchObject({ alreadyOrdered: true });
  });

  it("продление не «принято», если не сохранено; чужой замер и выдуманный id — отказ", async () => {
    vi.stubEnv("SALES_BOT", "1");
    const c = flowChat({ sessionId: "ext" });
    const a = await c.turn("3 дня", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, days: 3, startDate: "2026-12-21" } });
    const mId = c.q(a.cards)!.options[0]!.value;
    let r = await c.turn("продлить", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, measurementId: mId, extendToDays: 7 } });
    expect(r.text).not.toMatch(/принято/);
    expect(r.text).toMatch(/не оформить/);
    r = await c.turn("продлить", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, measurementId: "fake-id", extendToDays: 7 } });
    expect(r.text).toMatch(/Не нашёл такой замер/);
    r = await c.turn("результат", { kind: "simulate_measure", payload: { measurementId: "fake-id" } });
    expect(r.text).toMatch(/Не нашёл такой замер/);
  });

  it("тред с выдуманным measurementId создаётся без него", async () => {
    const d = deps();
    await post(d, { message: "привет", threadId: "th-fake", context: { placeId: fx.EVOS_PLACE_ID, measurementId: "no-such", format: "coffee" } });
    expect((await d.store.getThread("th-fake"))?.measurementId).toBeUndefined();
  });
});

// ── P2 #16: несколько мест за ход ───────────────────────────────────────────────────────────────────────
describe("#16 инструменты шага параллельно; таймаут не выбрасывает собранное", () => {
  const twoPlaces = (then: "text" | "hang"): LlmClient => {
    let call = 0;
    return {
      messages: {
        create: async (body) => {
          if (body.tool_choice) return msg([{ type: "tool_use", id: "s", name: "set_slots", input: {} }], "tool_use");
          if (!body.tools) return msg([{ type: "text", text: "Нашёл адреса." }]);
          call++;
          if (call === 1) {
            return msg([
              { type: "tool_use", id: "a", name: "get_place", input: { placeId: fx.EVOS_PLACE_ID } },
              { type: "tool_use", id: "b", name: "get_place", input: { placeId: "cell-C01331" } },
            ], "tool_use");
          }
          if (then === "hang") return new Promise(() => {});
          return msg([{ type: "text", text: "Оба места рядом." }]);
        },
      },
    };
  };

  it("два get_place в одном шаге идут одновременно, без вызова вердикта на каждое", async () => {
    const spy = spyData(30);
    const llm = twoPlaces("text");
    const creates = vi.spyOn(llm.messages, "create");
    const p = await liveTurn(llm, { message: "сравни два места", history: [], lang: "ru" }, { data: spy.ds, sessionId: "s", lang: "ru", newId: () => `c${Math.random()}`, format: "coffee" });
    expect(spy.maxLive).toBe(2);
    expect(creates).toHaveBeenCalledTimes(2); // ход с инструментами + ответ; без Haiku-вердикта на место
    expect(p.cards.filter((c) => c.type === "place")).toHaveLength(2);
    expect(p.text).toBe("Оба места рядом.");
  });

  it("модель зависла после инструментов → карточки и текст по ним, а не шаблон правил", async () => {
    const d = deps({ llm: twoPlaces("hang"), timeoutMs: 150 });
    await post(d, { message: "кофейня на Чиланзаре, аренда до $700" });
    const ev = await post(d, { message: "расскажи про EVOS и второй адрес" });
    const places = cardsOf(ev).filter((c) => c.type === "place");
    expect(places).toHaveLength(2);
    expect(textOf(ev)).toMatch(/оценка \d+ из 100/);
    expect((ev.at(-1)!.data as { scripted?: boolean }).scripted).toBeUndefined();
  });

  it("заказ, сделанный до обрыва, подтверждается", () => {
    const p = newProgress();
    p.orders.push({ placeId: "p", days: 3, startDate: "2026-12-21", measurementId: "m", title: "EVOS", duplicate: false });
    p.cards.push(questionCard("q", "format", "ru", TODAY));
    const r = composeLive(p, { text: "правила", cards: [] }, { lang: "ru", history: [] });
    expect(r.text).toMatch(/Замер у «EVOS» заказан: 3 дн\. с 2026-12-21/);
    const withText = composeLive({ ...p, text: "Готово, ставим камеру." }, { text: "", cards: [] }, { lang: "ru", history: [] });
    expect(withText.text).toMatch(/^Замер у «EVOS» заказан/);
  });
});

// ── P2 #17–#19 ──────────────────────────────────────────────────────────────────────────────────────────
describe("#18 числа из прошлых ходов не режутся", () => {
  it("цифра из карточки истории проходит, выдуманная — нет", async () => {
    const place = fx.places.find((p) => p.placeId === fx.EVOS_PLACE_ID)!;
    const history: StoredMessage[] = [
      { id: "u", role: "user", text: "расскажи про EVOS", cards: [], createdAt: "" },
      { id: "b", role: "bot", text: "Вот.", cards: [{ type: "place", id: "c", place: { placeId: place.placeId, title: place.title, score: place.score, verdict: "v", facts: [], actions: [] } }], createdAt: "" },
    ];
    expect(historyNumbers(history).has(place.score)).toBe(true);
    const say = (text: string): LlmClient => ({ messages: { create: async () => msg([{ type: "text", text }]) } });
    const td: ToolDeps = { data: createFixturesSource(), sessionId: "s", lang: "ru", newId: () => "x", format: "coffee" };
    const ok = await liveTurn(say(`Напоминаю: оценка ${place.score} из 100.`), { message: "напомни оценку", history, lang: "ru" }, td);
    expect(ok.text).toContain(String(place.score));
    const bad = await liveTurn(say("Там 98765 человек."), { message: "напомни", history, lang: "ru" }, td);
    expect(bad.text).toBe("");
  });
});

describe("#19 markdown не доходит до человека", () => {
  it("plainText снимает жирный, списки, заголовки, код", () => {
    expect(plainText("## Итог\n**Неделя** — лучше.\n- поток у двери\n* выходные\n1. `w1`")).toBe("Итог\nНеделя — лучше.\nпоток у двери\nвыходные\nw1");
    expect(plainText("Абзац один.\n\n\n\nАбзац два.")).toBe("Абзац один.\n\nАбзац два.");
    expect(plainText("Оценка 73 из 100 — 5*3")).toBe("Оценка 73 из 100 — 5*3");
  });
  it("ответ модели в чате без звёздочек", async () => {
    const llm: LlmClient = { messages: { create: async (b) => (b.tool_choice ? msg([{ type: "tool_use", id: "s", name: "set_slots", input: {} }], "tool_use") : msg([{ type: "text", text: "**Лучший** вариант — EVOS." }])) } };
    const ev = await post(deps({ llm }), { message: "кофейня на Чиланзаре, аренда до $700" });
    expect(textOf(ev)).not.toContain("*");
  });
});

// ── P2 #20: «почему?» ───────────────────────────────────────────────────────────────────────────────────
describe("#20 «Почему кофейня?» — доводы, а не карточка", () => {
  it("варианты вопроса распознаются", () => {
    for (const q of ["Почему кофейня?", "почему?", "А почему именно здесь", "за что такая оценка", "Nega?", "nima uchun bu joy"]) expect(WHY_RE.test(q)).toBe(true);
    expect(WHY_RE.test("сколько людей в обед")).toBe(false);
  });
  it("whyText: сильные и слабая стороны из компонентов, формат — если спросили", () => {
    const d = fx.places.find((p) => p.placeId === fx.EVOS_PLACE_ID)!;
    const t = whyText(d, "ru", "coffee", true);
    const top = [...d.components].sort((a, b) => b.value - a.value)[0]!;
    expect(t).toContain("формат «кофейня»");
    expect(t).toContain(`${top.label.toLowerCase()} — ${top.value} из 100`);
    expect(t).toMatch(/Слабое место/);
  });
  it("после шорт-листа «Почему кофейня?» не меняет формат и не повторяет карточку", async () => {
    const c = flowChat();
    await c.turn("кофейня на Чиланзаре, аренда до $700");
    await c.turn("расскажи подробнее про первый");
    const r = await c.turn("Почему кофейня?");
    expect(r.cards).toEqual([]);
    expect(r.text).toMatch(/Сильнее всего здесь/);
    expect(c.slots.format).toBe("coffee");
  });
});

// ── P2 #21: часы замера ─────────────────────────────────────────────────────────────────────────────────
describe("#21 get_measurement подписывает часы", () => {
  it("индекс 0 = 07:00", async () => {
    expect(Object.keys(labelHours([1, 2, 3]))).toEqual(["07:00", "08:00", "09:00"]);
    const out = await runTool("get_measurement", { measurementId: fx.measurementDemoEvos.measurementId }, { data: createFixturesSource(), sessionId: "s", lang: "ru", newId: () => "x" });
    const h = (out.result as { hourly: { weekday: Record<string, number> } }).hourly.weekday;
    expect(h["07:00"]).toBe(fx.measurementDemoEvos.hourly.weekday[0]);
    expect(h["12:00"]).toBe(fx.measurementDemoEvos.hourly.weekday[5]);
    expect(Object.keys(h).at(-1)).toBe("23:00");
  });
});

// ── P2 #22: «не знаю» ───────────────────────────────────────────────────────────────────────────────────
describe("#22 «не знаю» пропускает слот", () => {
  const toRent = async () => {
    const c = flowChat();
    let r = await c.turn("кофейня на Чиланзаре");
    for (let i = 0; i < 3 && c.q(r.cards)?.slot !== "rentBudget"; i++) r = await c.turn("x", { kind: "answer", payload: { slot: c.q(r.cards)!.slot, value: c.q(r.cards)!.options[0]!.value } });
    return { c, r };
  };
  it("на вопрос аренды есть чипса «Не знаю»; текст «не знаю» — дальше, без повтора", async () => {
    const { c, r } = await toRent();
    const q = c.q(r.cards)!;
    expect(q.slot).toBe("rentBudget");
    expect(q.options.at(-1)).toEqual({ label: "Не знаю", value: "skip" });
    const r2 = await c.turn("не знаю, подскажите");
    expect(c.q(r2.cards)?.slot).not.toBe("rentBudget");
  });
  it("чипса «Не знаю» — тоже пропуск", async () => {
    const { c } = await toRent();
    const r2 = await c.turn("Не знаю", { kind: "answer", payload: { slot: "rentBudget", value: "skip" } });
    expect(c.q(r2.cards)?.slot).not.toBe("rentBudget");
    expect(c.slots.rentBudget).toBeUndefined();
  });
  it("формат «не знаю» — другой текст, не тот же вопрос дословно", async () => {
    const c = flowChat();
    const r = await c.turn("хочу открыть что-то на Чиланзаре");
    expect(c.q(r.cards)?.slot).toBe("format");
    const r2 = await c.turn("не знаю");
    expect(c.q(r2.cards)?.slot).toBe("format");
    expect(r2.text).not.toBe(r.text);
  });
  it("адрес «не знаю» — подбор вместо адреса", () => {
    expect(extractRules("не знаю", { mode: "address", format: "coffee" }, "address").mode).toBe("pick");
    expect(DONT_KNOW_RE.test("bilmayman")).toBe(true);
  });
});

// ── P2 #23: узбекский апостроф ──────────────────────────────────────────────────────────────────────────
describe("#23 апострофы ʻ ’ ‘ ` → '", () => {
  it("формат и намерения узнаются с любым апострофом", () => {
    expect(normApostrophes("oʻlchov do‘kon ko’chasi qo`shni")).toBe("o'lchov do'kon ko'chasi qo'shni");
    expect(namedFormats("do‘kon ochmoqchiman")).toEqual(["minimarket"]);
    // Вопрос о цене — теперь ответ ценами тарифов (QA 20.12), апостроф по-прежнему нормализуется.
    expect(SALES_INTENT.test(normApostrophes("biznes profilʻi"))).toBe(true);
    expect(PRICE_RE.test(normApostrophes("o‘lchov narxi"))).toBe(true);
    expect(extractRules("farqi yoʻq", {}, "area").area).toBe("any");
  });
});

// ── P2 #24 ──────────────────────────────────────────────────────────────────────────────────────────────
describe("#24 известные баги", () => {
  beforeEach(() => { vi.stubEnv("SALES_BOT", "1"); });
  const toResult = async () => {
    const c = flowChat();
    let r = await c.turn("кофейня на Чиланзаре, аренда до $700");
    for (let i = 0; i < 4 && c.q(r.cards)?.slot !== "profileOffer"; i++) {
      const qq = c.q(r.cards);
      if (!qq) break;
      r = await c.turn("x", { kind: "answer", payload: { slot: qq.slot, value: qq.options[0]!.value } });
    }
    expect(c.q(r.cards)?.slot).toBe("profileOffer");
    return c;
  };
  it("свободный вопрос после шорт-листа (висит «соберу профиль?») — не интервью", async () => {
    const c = await toResult();
    const r = await c.turn("а что со вторым адресом?");
    expect(r.cards.some((x) => x.type === "question" && ["format", "area", "rentBudget", "sqm"].includes(x.slot))).toBe(false);
    expect(r.freeform).toBe(true);
  });
  it("«да» и «потом» текстом", async () => {
    let c = await toResult();
    let r = await c.turn("да, давайте");
    expect(c.q(r.cards)?.slot).toBe("profile.concept");
    c = await toResult();
    r = await c.turn("потом");
    expect(r.text).toMatch(/профиль бизнеса/);
  });
  it("«8 000 000 сум» — не доллары", () => {
    expect(detectMoney("аренда до 8 000 000 сум").rent).toBe(660);
    expect(detectMoney("аренда 8 млн сум").rent).toBe(660);
    expect(detectMoney("аренда до $700").rent).toBe(700);
  });
  it("Haiku не вписывает сумы как USD", async () => {
    const llm: LlmClient = { messages: { create: async () => msg([{ type: "tool_use", id: "s", name: "set_slots", input: { rent_max_usd: 8000000 } }], "tool_use") } };
    expect((await haikuSlots(llm, "аренда 8000000 сум", {}, "rentBudget", "ru")).rentBudget).toBeUndefined();
  });
  it("свободный ответ профиля → значение кнопки, не дословно", () => {
    expect(profileValue("stage", "два-три адреса")).toBe("few");
    expect(profileValue("stage", "только этот один")).toBe("one");
    expect(profileValue("audience", "в основном студенты")).toBe("students");
    expect(profileValue("peak", "вечером после работы")).toBe("evening");
    expect(profileValue("avgCheck", "около 45 000 сум")).toBe("30_60");
    expect(profileValue("avgCheck", "50k")).toBe("30_60");
    expect(profileValue("concept", "своя кофейня с собой")).toBe("own");
    expect(profileValue("peak", "не знаю")).toBe(UNKNOWN);
    const s = applyProfileAnswer({}, "audience", "ну какие-то люди ходят мимо");
    expect(s.profile?.audience).toBe(UNKNOWN);
    const card = businessProfileCard("c", { format: "pharmacy", profile: { audience: UNKNOWN, stage: "few" } }, "ru", "EVOS");
    expect(card.type === "business_profile" && card.profile.facts.map((f) => f.value)).toEqual(["2–3"]);
  });
  it("причина недели не спорит с утренним пиком", () => {
    const o = offerMeasurement({ format: "coffee", profile: { peak: "morning", stage: "one" } }, "ru");
    expect(o.recommendedId).toBe("w1");
    expect(o.reason).not.toMatch(/Ваш пик — вечер/);
    expect(offerMeasurement({ format: "pharmacy", profile: { peak: "evening" } }, "ru").reason).toMatch(/Ваш пик — вечер/);
  });
});

// ── P2 #25 ──────────────────────────────────────────────────────────────────────────────────────────────
describe("#25 меньше повторов", () => {
  const place = fx.places[0]!;
  const card: Card = { type: "place", id: "c1", place: { placeId: place.placeId, title: place.title, score: place.score, verdict: "v", facts: [], actions: [] } };
  it("карточку, уже показанную, не повторяем; в треде — карточку самого места тоже", () => {
    const history: StoredMessage[] = [{ id: "b", role: "bot", text: "", cards: [card], createdAt: "" }];
    expect(freshCards([{ ...card, id: "c2" }], history)).toEqual([]);
    expect(freshCards([{ ...card, id: "c2" }], [], { placeId: place.placeId })).toEqual([]);
    expect(freshCards([{ ...card, id: "c2" }, { ...card, id: "c3" }], [])).toHaveLength(1);
  });
  it("ответ модели без инструментов — без запасной карточки правил", () => {
    const p = { ...newProgress(), text: "Да, место хорошее." };
    expect(composeLive(p, { text: "x", cards: [card] }, { lang: "ru", history: [] }).cards).toEqual([]);
  });
  it("в чате места Haiku-слоты не вызываются", async () => {
    const calls: string[] = [];
    const llm: LlmClient = { messages: { create: async (b) => { calls.push(b.tool_choice ? "slots" : "reply"); return msg([{ type: "text", text: "Ок." }]); } } };
    await post(deps({ llm }), { message: "сколько людей?", threadId: "th-25", context: { placeId: fx.EVOS_PLACE_ID, format: "coffee" } });
    expect(calls).not.toContain("slots");
  });
});
