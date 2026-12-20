// QA на проде 20.12 (C1–C2, M1–M10, мелочи) + API QA (чужой замер, ошибки роутов). Каждый пункт — регрессионный тест.
import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Card, CardAction, ChatContext, Slots } from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import { createFixturesSource } from "@/lib/data/fixtures";
import type { DataSource } from "@/lib/data";
import { knownLandmark } from "@/lib/geo/landmark";
import { flowTurn, type FlowCtx } from "./flow";
import { handleChat, handleGeocode, handleHistory, handleParse, handleThreads } from "./handler";
import { addressInText, extractRules, startDateChips } from "./interview";
import { liveTurn, type LlmClient } from "./live";
import { whyText } from "./narrate";
import { orderProblem } from "./order";
import { detectMoney } from "./parse";
import { systemPrompt } from "./prompts/system";
import { applyProfileAnswer, nextProfileKey, OFFER_LATER_RE, OFFER_YES_RE, recommendTariff } from "./sales";
import { createMemoryStore, type StoredMessage } from "./store";
import { cleanModelText, fixPlurals, fixUzScale } from "./text";
import { placeForModel, runTool, type ToolDeps } from "./tools";
import type { ChatDeps } from "./turn";
import type { Geocoder } from "./parse";

const TODAY = new Date("2026-12-20T09:00:00Z"); // воскресенье
const msg = (content: unknown[], stop = "end_turn") => ({ stop_reason: stop, content, usage: {} }) as unknown as Anthropic.Message;
const say = (text: string, seen?: Anthropic.MessageCreateParamsNonStreaming[]): LlmClient =>
  ({ messages: { create: async (b) => { seen?.push(b); return msg([{ type: "text", text }]); } } });

const KATARTAL: Geocoder = async (q) => ({ displayName: `${q}, Chilonzor tumani`, district: "Chilonzor tumani", lat: 41.2794, lon: 69.198 });

function chat(opts: { context?: ChatContext; data?: DataSource; sessionId?: string; geocode?: Geocoder; extract?: FlowCtx["extract"]; slots?: Slots; today?: Date } = {}) {
  const data = opts.data ?? createFixturesSource();
  const history: StoredMessage[] = [];
  let slots: Slots = opts.slots ?? {};
  let n = 0;
  const turn = async (message: string, action?: CardAction) => {
    const ctx: FlowCtx = {
      data, sessionId: opts.sessionId ?? "qa-t", lang: "ru", newId: () => `id${++n}`, today: opts.today ?? TODAY, history: [...history],
      geocode: opts.geocode ?? KATARTAL, ...(opts.context ? { context: opts.context } : {}), ...(opts.extract ? { extract: opts.extract } : {}),
    };
    const r = await flowTurn(ctx, message, action, slots);
    slots = r.slots.slots;
    history.push({ id: `u${n}`, role: "user", text: message, cards: [], createdAt: "" });
    history.push({ id: `b${n}`, role: "bot", text: r.text, cards: r.cards, createdAt: "" });
    return r;
  };
  const q = (cards: Card[]) => cards.find((c) => c.type === "question") as Extract<Card, { type: "question" }> | undefined;
  return { turn, q, history, data, get slots() { return slots; } };
}
const ADDRESS_SLOTS: Slots = { mode: "address", format: "pharmacy", rentBudget: { maxUsd: 800 }, sqm: { max: 50 }, hours: "day" };

beforeEach(() => { vi.stubEnv("DEMO_NOW", TODAY.toISOString()); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("C1: «нет …» с содержанием при открытом предложении профиля — обычный ход", () => {
  beforeEach(() => { vi.stubEnv("SALES_BOT", "1"); });

  it("отказ — только голое «нет» / «потом»", () => {
    for (const s of ["нет", "Нет, спасибо", "потом", "не сейчас.", "yo'q"]) expect(OFFER_LATER_RE.test(s)).toBe(true);
    for (const s of ["нет, у меня свой адрес: Амира Темура 15", "нет, лучше подберите в Юнусабаде"]) expect(OFFER_LATER_RE.test(s)).toBe(false);
    expect(OFFER_YES_RE.test("да, давайте")).toBe(true);
    expect(OFFER_YES_RE.test("да, но сначала подберите в Юнусабаде")).toBe(false);
  });

  it("адрес после «нет,» не теряется; «подберите в Юнусабаде» — подбор", async () => {
    const c = chat({ slots: ADDRESS_SLOTS });
    const r1 = await c.turn("ул. Катартал, 12");
    expect(r1.cards.map((x) => x.type)).toEqual(["place", "question"]); // результат + «соберу профиль?»
    const r2 = await c.turn("нет, у меня свой адрес: Амира Темура 15");
    expect(r2.text).not.toMatch(/Если понадобится/);
    expect(c.slots).toMatchObject({ mode: "address", address: "Амира Темура 15" });
    expect(r2.cards.some((x) => x.type === "place")).toBe(true);

    const d = chat({ slots: ADDRESS_SLOTS });
    await d.turn("ул. Катартал, 12");
    const r3 = await d.turn("лучше подберите мне место в Юнусабаде");
    expect(r3.text).not.toMatch(/Если понадобится/);
    expect(d.slots.mode).toBe("pick");
    expect(d.slots.area).toEqual(["Yunusobod"]);
    expect(d.slots.address).toBeUndefined();
  });

  it("addressInText: адрес с домом, без адреса — нет", () => {
    expect(addressInText("нет, у меня свой адрес: Амира Темура 15")).toBe("Амира Темура 15");
    expect(addressInText("по адресу ул. Катартал, 12")).toBe("ул. Катартал, 12");
    expect(addressInText("у меня свой адрес")).toBeUndefined();
  });
});

describe("C2: проверка цифр не озвучивается", () => {
  it("служебные фразы и предложения с цифрой не из данных выбрасываются, остальное остаётся", () => {
    const keep = (n: number) => [6, 500, 76, 100].includes(n);
    const out = cleanModelText(
      "В 500 м 6 конкурентов. Количество конкурентов я назвал без данных из инструментов, не стоит использовать. Цифры из прошлого ответа подтвердились. Я не сверял цифры с замером. Уточню у специалистов. Там 98765 жителей. Оценка 76 из 100.",
      keep, (s) => [...s.matchAll(/\d+/g)].map((m) => Number(m[0])),
    );
    expect(out).toBe("В 500 м 6 конкурентов. Оценка 76 из 100.");
  });

  it("liveTurn: верный ответ с лишним предложением — отдаём верную часть, без пересказа проверки", async () => {
    const p = await liveTurn(say("Оценка 76 из 100. Я назвал это без данных из инструментов."), { message: "оценка 76?", history: [], lang: "ru" },
      { data: createFixturesSource(), sessionId: "s", lang: "ru", newId: () => "x" });
    expect(p.text).toBe("Оценка 76 из 100.");
  });

  it("промпт: цифры из истории верны, не обещать специалистов", () => {
    const s = systemPrompt("ru", {});
    expect(s).toMatch(/прошлых ответах верны/);
    expect(s).toMatch(/специалистов/);
    expect(systemPrompt("uz", {})).toMatch(/Mutaxassis/);
  });
});

describe("M1: профиль из свободного текста — все поля, пик несколькими значениями", () => {
  it("концепция + чек в одном ответе; клиент + два пика", () => {
    let s: Slots = { format: "pharmacy" };
    s = applyProfileAnswer(s, "concept", "премиум аптека, средний чек 80 тысяч сум");
    expect(s.profile).toMatchObject({ concept: "premium", avgCheck: "60_120" });
    expect(nextProfileKey(s.profile)).toBe("audience");
    s = applyProfileAnswer(s, "audience", "семьи с детьми, пик вечером и в выходные");
    expect(s.profile).toMatchObject({ audience: "families", peak: "evening,weekend" });
    expect(nextProfileKey(s.profile)).toBe("stage"); // пик не переспрашиваем
    expect(recommendTariff(s.profile!, "pharmacy")).toBe("w1");
  });
  it("кнопка — как раньше, одно значение", () => {
    expect(applyProfileAnswer({}, "peak", "lunch").profile).toEqual({ peak: "lunch" });
  });
});

describe("M2: «не знаю» закрывает ТЕКУЩИЙ вопрос и не повторяется", () => {
  it("подбор: «не знаю» на район, потом на аренду — аренду второй раз не спрашиваем", async () => {
    const c = chat();
    const r1 = await c.turn("кофейня");
    expect(c.q(r1.cards)?.slot).toBe("area");
    const r2 = await c.turn("Не знаю");
    expect(c.slots.area).toBe("any");
    expect(c.q(r2.cards)?.slot).toBe("rentBudget");
    const r3 = await c.turn("Не знаю");
    expect(c.q(r3.cards)?.slot).not.toBe("rentBudget");
    expect(c.slots.area).toBe("any");
  });

  it("чипса «Не знаю» с пустым текстом: вопрос не возвращается", async () => {
    const c = chat();
    await c.turn("кофейня");
    await c.turn("", { kind: "answer", payload: { slot: "area", value: "Chilonzor" } });
    await c.turn("", { kind: "answer", payload: { slot: "rentBudget", value: "skip" } });
    const r = await c.turn("", { kind: "answer", payload: { slot: "sqm", value: "skip" } });
    expect(c.q(r.cards)?.slot).not.toBe("rentBudget");
  });

  it("мой адрес: «не знаю» на аренду не пишется в район и не повторяет вопрос", async () => {
    const c = chat({ slots: { mode: "address", format: "coffee" } });
    const r1 = await c.turn("ул. Катартал, 12");
    expect(c.q(r1.cards)?.slot).toBe("rentBudget");
    const r2 = await c.turn("не знаю");
    expect(c.slots.area).toBeUndefined();
    expect(c.q(r2.cards)?.slot).not.toBe("rentBudget");
    expect(extractRules("не знаю", {}, "rentBudget").area).toBeUndefined();
  });
});

describe("M3: ориентиры", () => {
  it("свои ориентиры: «у Чорсу», «возле Tashkent City», «у метро Ойбек»; улица — не ориентир", () => {
    expect(knownLandmark("кофейня у Чорсу")?.district).toBe("Shayhontohur");
    expect(knownLandmark("возле Tashkent City")?.district).toBe("Shayhontohur");
    expect(knownLandmark("рядом с рынком Чорсу")?.ru).toBe("рынок Чорсу");
    expect(knownLandmark("у метро Ойбек")?.district).toBe("Mirobod");
    expect(knownLandmark("ул. Чорсу 5")).toBeUndefined();
  });

  it("«кофейня рядом с Чорсу до 600 долларов» — район из ориентира, подпись по-русски", async () => {
    const geocode = vi.fn<Geocoder>(async () => null);
    const c = chat({ geocode });
    const r = await c.turn("кофейня рядом с Чорсу до 600 долларов");
    expect(c.slots.area).toEqual(["Shayhontohur"]);
    expect(r.text).toContain("рынок Чорсу");
    expect(r.text).toContain("Шайхантахурский район");
    expect(r.text).not.toMatch(/Tumani|bozori/);
  });

  it("подбор: «у метро Ойбек» — район Мирабад, а не «мой адрес» (даже если Haiku решил, что это адрес)", async () => {
    const extract: FlowCtx["extract"] = async (_t, s) => ({ ...s, mode: "address", address: "у метро Ойбек" });
    const c = chat({ extract });
    const r = await c.turn("аптека у метро Ойбек");
    expect(c.slots.mode).not.toBe("address");
    expect(c.slots.address).toBeUndefined();
    expect(c.slots.area).toEqual(["Mirobod"]);
    expect(r.text).toContain("Мирабадский район");
  });
});

describe("M3: подтверждение адреса на языке чата", () => {
  it("«Mirobod Tumani, Toshkent» в подписи — «Мирабадский район, Ташкент»", async () => {
    const geocode: Geocoder = async () => ({ displayName: "Shahrisabz ko'chasi, 5, Mirobod Tumani, Toshkent", district: "Mirobod Tumani", lat: 41.3, lon: 69.27 });
    const c = chat({ geocode, slots: { mode: "address", format: "coffee" } });
    const r = await c.turn("ул. Шахрисабз, 5");
    expect(r.text).toContain("Мирабадский район, Ташкент");
    expect(r.text).not.toMatch(/Tumani|Toshkent/);
  });
});

describe("M4: «подберите места» в режиме адреса — смена режима", () => {
  it("«а теперь подберите места в Юнусабаде» → подбор, без «не нашёл адрес»", async () => {
    const c = chat({ slots: ADDRESS_SLOTS });
    await c.turn("ул. Катартал, 12");
    const r = await c.turn("а теперь подберите места в Юнусабаде");
    expect(r.text).not.toMatch(/Не нашёл этот адрес/);
    expect(c.slots).toMatchObject({ mode: "pick", area: ["Yunusobod"] });
    const u = chat({ slots: { ...ADDRESS_SLOTS, address: "x", point: { lat: 41.28, lon: 69.2 } } });
    await u.turn("joy tanlab bering Yunusobodda");
    expect(u.slots.mode).toBe("pick");
  });
});

describe("M5: взвешенное значение конкурентов — не число мест в радиусе", () => {
  it("get_place для модели помечает weighted и count_in_radius; промпт велит «в N м» только по счётным", async () => {
    const ds = createFixturesSource();
    const d = await ds.getPlace(fx.EVOS_PLACE_ID, "coffee", "ru");
    const facts = (placeForModel(d) as { sections: { facts: { label: string; kind?: string }[] }[] }).sections.flatMap((s) => s.facts);
    const weighted = facts.filter((f) => /с учётом расстояния/.test(f.label));
    expect(weighted.length).toBeGreaterThan(0);
    expect(weighted.every((f) => f.kind === "weighted")).toBe(true);
    expect(facts.find((f) => /в 500 м/.test(f.label) && /Конкуренты|Похожие/.test(f.label))?.kind).toBe("count_in_radius");
    expect(systemPrompt("ru", {})).toMatch(/не называй его количеством конкурентов/);
    expect(systemPrompt("uz", {})).toMatch(/masofa hisobga olingan/);
  });
});

describe("M5: текст по карточке места видит пометку weighted", () => {
  it("open_place → modelSay получает факты с kind", async () => {
    const bodies: string[] = [];
    const llm: LlmClient = { messages: { create: async (b) => { bodies.push(JSON.stringify(b.messages)); return msg([{ type: "text", text: "Ок." }]); } } };
    await (await post(deps({ llm }), { message: "", action: { kind: "open_place", payload: { placeId: fx.EVOS_PLACE_ID } }, slots: { format: "coffee" } })).text();
    expect(bodies.some((b) => b.includes("count_in_radius") && b.includes("weighted"))).toBe(true);
  });
});

describe("M6: чат замера", () => {
  const ctx: ChatContext = { placeId: fx.EVOS_PLACE_ID, measurementId: fx.measurementDemoEvos.measurementId, format: "coffee" };
  it("«сколько людей проходит в обед?» — часы 12:00 и 13:00 из замера, слоты не меняются", async () => {
    const c = chat({ context: ctx, slots: { format: "coffee" } });
    const r = await c.turn("сколько людей проходит в обед?");
    const wd = fx.measurementDemoEvos.hourly.weekday;
    expect(r.text).toContain(`12:00 — ${String(wd[5]).replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`);
    expect(r.text).toContain("13:00");
    expect(r.freeform).toBe(false);
    expect(c.slots.hours).toBeUndefined();
  });
  it("«стоит ли продлевать?» — ответ из данных замера, не шаблон доводов", async () => {
    const c = chat({ context: ctx });
    const r = await c.turn("стоит ли продлевать?");
    expect(r.text).toMatch(/^Замер шёл \d+ дн\./);
    expect(r.text).not.toMatch(/Сильнее всего здесь/);
  });
});

describe("M7: перенос замера", () => {
  it("«можно перенести замер на 26 декабря?» — честно «нельзя», второй заказ не создаётся", async () => {
    const data = createFixturesSource();
    const c = chat({ data, context: { placeId: fx.EVOS_PLACE_ID, format: "coffee" }, sessionId: "resched" });
    await c.turn("", { kind: "order_measure", payload: { placeId: fx.EVOS_PLACE_ID, days: 3, startDate: "2026-12-22" } });
    const before = (await data.listMeasurements("resched")).items.length;
    const r = await c.turn("можно перенести замер на 26 декабря?");
    expect(r.text).toMatch(/Перенести дату уже заказанного замера в чате пока нельзя/);
    expect(r.text).not.toMatch(/команд/i);
    expect((await data.listMeasurements("resched")).items.length).toBe(before);
    // Модель не может «перенести» вторым заказом.
    const td: ToolDeps = { data, sessionId: "resched", lang: "ru", newId: () => "x", today: TODAY, format: "coffee" };
    await expect(runTool("order_measurement", { placeId: fx.EVOS_PLACE_ID, days: 3, startDate: "2026-12-26" }, td)).rejects.toThrow(/Перенести/);
  });
});

describe("M8: deep — разбор с рисками, без шаблона", () => {
  it("deep: Sonnet, больше токенов, правила глубокого разбора", async () => {
    const seen: Anthropic.MessageCreateParamsNonStreaming[] = [];
    await liveTurn(say("Разбор.", seen), { message: "почему аптека лучше?", history: [], lang: "ru", model: "claude-sonnet-5-5" },
      { data: createFixturesSource(), sessionId: "s", lang: "ru", newId: () => "x" });
    expect(seen[0]!.model).toBe("claude-sonnet-5-5");
    expect(seen[0]!.max_tokens).toBeGreaterThanOrEqual(1600);
    expect(String(seen[0]!.system)).toMatch(/главные риски/);
  });
  it("фолбэк «почему?» называет риски; после замера не предлагает замер", async () => {
    const d = await createFixturesSource().getPlace(fx.EVOS_PLACE_ID, "coffee", "ru");
    expect(whyText(d, "ru", "coffee")).toMatch(/Слабое место/);
    expect(whyText(d, "ru", "coffee", false, { measured: true })).not.toMatch(/замером/);
  });
});

describe("M10: мой адрес — модель не подбирает шорт-лист по другому району", () => {
  it("liveTurn в режиме адреса без find_shortlist; промпт про свой адрес", async () => {
    const seen: Anthropic.MessageCreateParamsNonStreaming[] = [];
    await liveTurn(say("Ок.", seen), { message: "вечером", history: [], lang: "ru", slots: { mode: "address", format: "coffee", point: { lat: 41.28, lon: 69.2 } } },
      { data: createFixturesSource(), sessionId: "s", lang: "ru", newId: () => "x" });
    expect((seen[0]!.tools ?? []).map((x) => (x as { name: string }).name)).not.toContain("find_shortlist");
    expect(String(seen[0]!.system)).toMatch(/проверяет свой адрес/);
  });
  it("ответ после результата в режиме адреса — про свой адрес, а не про старый шорт-лист", async () => {
    vi.stubEnv("SALES_BOT", "1");
    const c = chat({ slots: { format: "coffee", area: ["Chilonzor"], rentBudget: { maxUsd: 800 } } });
    const sl = await c.turn("кофейня на Чиланзаре до $800 аренда");
    expect(sl.cards.some((x) => x.type === "shortlist")).toBe(true);
    await c.turn("нет, у меня свой адрес: ул. Катартал, 12");
    const r = await c.turn("вечером");
    expect(r.cards.some((x) => x.type === "shortlist")).toBe(false);
    expect(c.slots.mode).toBe("address");
  });
});

describe("мелочи QA 20.12", () => {
  it("«сколько стоит замер камерой?» в чате места — цены тарифов", async () => {
    vi.stubEnv("SALES_BOT", "1");
    const c = chat({ context: { placeId: fx.EVOS_PLACE_ID, format: "coffee" } });
    const r = await c.turn("сколько стоит замер камерой?");
    expect(r.text).toMatch(/490\s000 сум/);
    expect(r.cards.some((x) => x.type === "measure_offer")).toBe(true);
    expect(r.cards.some((x) => x.type === "question")).toBe(false);
  });

  it("«замер на 1 день» — объясняем, почему от 3 дней", async () => {
    const c = chat({ context: { placeId: fx.EVOS_PLACE_ID, format: "coffee" } });
    expect((await c.turn("можно замер на 1 день?")).text).toMatch(/Меньше 3 дней не ставим/);
  });

  it("чипсы даты: завтра понедельник — без второго «понедельника»; сегодня по Ташкенту не принимаем", () => {
    const chips = startDateChips(TODAY, "ru");
    expect(new Set(chips.map((c) => c.value)).size).toBe(3);
    expect(chips.map((c) => c.value)).toEqual(["2026-12-21", "2026-12-22", "2026-12-28"]);
    const late = new Date("2026-12-20T20:00:00Z"); // в Ташкенте уже 21-е, 01:00
    expect(startDateChips(late, "ru")[0]!.value).toBe("2026-12-22");
    expect(orderProblem(3, "2026-12-21", late)).toBe("badDate");
    expect(orderProblem(3, "2026-12-22", late)).toBeNull();
  });

  it("другие города — только Ташкент; «ТЦ Самарканд Дарвоза» — ориентир Ташкента", async () => {
    expect((await chat().turn("кофейня в Самарканде")).text).toMatch(/только Ташкент/);
    expect((await chat().turn("аптека в ТЦ Самарканд Дарвоза")).text).not.toMatch(/только Ташкент/);
  });

  it("сумы по-узбекски: «8 mln so'mgacha», «8 million so'm»", () => {
    expect(detectMoney("ijara 8 mln so'mgacha").rent).toBeGreaterThan(0);
    expect(detectMoney("8 million so'm").budget).toBeGreaterThan(0);
    expect(detectMoney("8 миллионов сум").budget).toBeGreaterThan(0);
  });

  it("«76 dan 100» → «100 dan 76», «34 конкурентов» → «34 конкурента», округление не выходит к человеку", () => {
    expect(fixUzScale("baho 76 dan 100")).toBe("baho 100 dan 76");
    expect(fixUzScale("baho 100 dan 76")).toBe("baho 100 dan 76");
    expect(fixPlurals("34 конкурентов рядом, 21 конкурентов, 11 конкурентов")).toBe("34 конкурента рядом, 21 конкурент, 11 конкурентов");
    expect(cleanModelText("75,75 против 75,90 — это округление. Bu yaxlitlanmagan qiymat. Оценка 76 из 100.")).toBe("Оценка 76 из 100.");
    expect(cleanModelText("Подробности по карточкам ниже. Оценка 76 из 100.")).toBe("Оценка 76 из 100.");
  });

  it("markdown из старой истории не уходит ни в ответ истории, ни модели", async () => {
    const store = createMemoryStore();
    await store.append("md", { id: "1", role: "bot", text: "Берите **3 дня**.", cards: [], createdAt: "2026-12-20T00:00:00Z" });
    const res = await handleHistory(new Request("http://x/api/chat/history?sessionId=md"), { ...deps(), store });
    expect(((await res.json()) as { messages: { text: string }[] }).messages[0]!.text).toBe("Берите 3 дня.");
  });

  it("язык ответа — по lang, даже если вопрос вперемешку", () => {
    expect(systemPrompt("ru", {})).toMatch(/Отвечай по-русски, даже если/);
    expect(systemPrompt("uz", {})).toMatch(/O'zbekcha javob ber, savol aralash/);
  });
});

function deps(over: Partial<ChatDeps> = {}): ChatDeps {
  let n = 0;
  const ds = createFixturesSource();
  return { llm: null, data: () => ds, store: createMemoryStore(), newId: () => `id-${++n}`, timeoutMs: 300, geocode: KATARTAL, ...over };
}
const post = (d: ChatDeps, body: Record<string, unknown>, url = "http://x/api/chat") =>
  handleChat(new Request(url, { method: "POST", body: JSON.stringify({ sessionId: "s", ...body }) }), d);
async function sseText(res: Response) { return res.text(); }

describe("API QA: замер другой сессии не читается из чата", () => {
  async function foreign(data: DataSource) {
    return (await data.orderMeasurement("other-session", { placeId: fx.EVOS_PLACE_ID, days: 3, startDate: "2026-12-22" })).measurementId;
  }
  it("open_measurement с чужим id — «не нашёл», демо — читается", async () => {
    const data = createFixturesSource();
    const id = await foreign(data);
    const c = chat({ data, sessionId: "me" });
    const r = await c.turn("", { kind: "open_measurement", payload: { measurementId: id } });
    expect(r.cards).toEqual([]);
    expect(r.text).toMatch(/Не нашёл такой замер/);
    const demo = await c.turn("", { kind: "open_measurement", payload: { measurementId: fx.measurementDemoEvos.measurementId } });
    expect(demo.cards[0]?.type).toBe("measure_result");
  });
  it("новый тред с чужим context.measurementId — замер в тред не берётся", async () => {
    const d = deps();
    const id = await foreign(d.data());
    const body = await sseText(await post(d, { sessionId: "me", threadId: "t-foreign", message: "сколько людей?", context: { placeId: fx.EVOS_PLACE_ID, measurementId: id, format: "coffee" } }));
    expect(body).not.toContain("measure_result");
    expect((await d.store.getThread("t-foreign"))?.measurementId).toBeUndefined();
  });
  it("get_measurement инструментом: чужой — ошибка, свой и демо — да", async () => {
    const data = createFixturesSource();
    const id = await foreign(data);
    const td: ToolDeps = { data, sessionId: "me", lang: "ru", newId: () => "x" };
    await expect(runTool("get_measurement", { measurementId: id }, td)).rejects.toThrow();
    await expect(runTool("get_measurement", { measurementId: fx.measurementDemoEvos.measurementId }, td)).resolves.toBeTruthy();
    await expect(runTool("get_measurement", { measurementId: id }, { ...td, sessionId: "other-session" })).resolves.toBeTruthy();
  });
});

describe("API QA: ошибки роутов чата — на языке запроса, без падений", () => {
  const errOf = async (r: Response) => ((await r.json()) as { error: { code: string; message: string } }).error;
  it("history/threads без sessionId — 400 по-русски / по-узбекски, не английский", async () => {
    const r = await handleHistory(new Request("http://x/api/chat/history"), deps());
    expect(r.status).toBe(400);
    expect((await errOf(r)).message).toMatch(/[а-я]/);
    const u = await handleThreads(new Request("http://x/api/chat/threads?lang=uz"), deps());
    expect(u.status).toBe(400);
    expect((await errOf(u)).message).toMatch(/So'rov/);
  });
  it("история: ошибка хранилища — JSON-ошибка, а не падение", async () => {
    const store = { ...createMemoryStore(), list: async () => { throw new Error("db down"); } };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await handleHistory(new Request("http://x/api/chat/history?sessionId=s"), { ...deps(), store });
    expect(r.status).toBe(500);
    expect((await errOf(r)).code).toBe("internal");
  });
  it("NUL в sessionId чата — 400, а не внутренняя ошибка в SSE", async () => {
    const r = await post(deps(), { sessionId: "a\u0000b", message: "кофейня" });
    expect(r.status).toBe(400);
    expect((await errOf(r)).code).toBe("bad_request");
  });
  it("геокодер: плохие lat/lon и длинный q — локализованная ошибка", async () => {
    const r = await handleGeocode(new Request("http://x/api/geocode?lat=a&lon=b&lang=uz"), async () => []);
    expect((await errOf(r)).message).toMatch(/So'rov/);
    const q = await handleGeocode(new Request(`http://x/api/geocode?q=${"a".repeat(201)}`), async () => []);
    expect((await errOf(q)).message).toMatch(/[а-я]/);
  });
  it("parse: ?lang=uz в ошибке; текст длиннее 1000 — too_long без геокодера", async () => {
    const geocode = vi.fn<Geocoder>(async () => null);
    const bad = await handleParse(new Request("http://x/api/requests/parse?lang=uz", { method: "POST", body: "{}" }), { geocode });
    expect(bad.status).toBe(400);
    expect((await errOf(bad)).message).toMatch(/So'rov/);
    const long = await handleParse(new Request("http://x/api/requests/parse", { method: "POST", body: JSON.stringify({ text: `рядом с ${"х".repeat(1000)}` }) }), { geocode });
    expect(long.status).toBe(400);
    expect((await errOf(long)).code).toBe("too_long");
    expect(geocode).not.toHaveBeenCalled();
  });
  it("context.format «fastfood» — это lavash, не 400", async () => {
    const r = await post(deps(), { threadId: "t-ff", message: "почему?", context: { placeId: fx.EVOS_PLACE_ID, format: "fastfood" } });
    expect(r.status).toBe(200);
    expect(await r.text()).toContain("event: done");
  });
});
