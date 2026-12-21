// Живой режим: Claude с tool use. Инструменты исполняются через DataSource, карточки строит бэкенд.
import type Anthropic from "@anthropic-ai/sdk";
import type { Card, CardAction, ChatContext, Lang, PlaceDetail, Slots } from "@nuqta/contracts";
import { Slots as SlotsSchema } from "@nuqta/contracts";
import { narrate } from "./narrate";
import { collectNumbers, extractNumbers, SCALE_NUMBERS, spokenNumbers } from "./numbers";
import { extractSystemPrompt, lineSystemPrompt, salesPrompt, sayPrompt, systemPrompt } from "./prompts/system";
import { t } from "./prompts/strings";
import type { StoredMessage } from "./store";
import { UZS_RE } from "./parse";
import { cleanModelText, plainText } from "./text";
import { runTool, TOOL_DEFS, WEIGHTED_FACT_RE, type ToolDeps, type ToolOutput } from "./tools";
import { SET_SLOTS } from "./prompts/tool-defs";
export type TurnResult = { text: string; cards: Card[] };

export const SONNET = "claude-sonnet-5-5";
export const HAIKU = "claude-haiku-5-5";

/**
 * Короткие ответы: модели 5.5 думают по умолчанию, и раздумья считаются в max_tokens (пустой или обрезанный текст).
 * Haiku 5.5 (всё, кроме deep): adaptive по умолчанию, effort low + запас токенов на раздумья — `disabled` у Haiku
 * допустим, но тогда модель чаще пропускает нужный инструмент. Sonnet 5.5 (только deep): between_tools — без раздумий
 * в тексте, допустим при effort по умолчанию (high).
 */
export function replyParams(model: string, maxTokens: number): { model: string; max_tokens: number } {
  if (model === SONNET) return { model, max_tokens: maxTokens, thinking: { type: "between_tools" } } as never;
  if (model === HAIKU) return { model, max_tokens: maxTokens + 1000, output_config: { effort: "low" } } as never;
  return { model, max_tokens: maxTokens };
}
/** Технические id (measurementId, placeId, …) модели не нужны: без них она их и не перескажет. */
const withoutIds = (key: string, value: unknown) => (/^(id|\w+Id)$/.test(key) ? undefined : value);
/** Текст ответа (блоки thinking пропускаются), только если модель закончила сама: не упёрлась в лимит и не отказала. */
export const finishedText = (res: Anthropic.Message): string =>
  res.stop_reason === "max_tokens" || (res.stop_reason as string) === "refusal"
    ? ""
    : plainText(res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim());
const MAX_STEPS = 5; // ходов с инструментами за одно сообщение: потолок расхода токенов
const HISTORY_LIMIT = 12;

/** Минимум от Anthropic SDK, который нам нужен (в тестах подменяется моком). */
export type LlmClient = {
  messages: { create(body: Anthropic.MessageCreateParamsNonStreaming, opts?: { signal?: AbortSignal }): Promise<Anthropic.Message> };
};

type Input = {
  message: string; action?: CardAction; history: StoredMessage[]; lang: Lang; signal?: AbortSignal; model?: string; slots?: Slots;
  context?: ChatContext; today?: string;
};

function historyMessages(history: StoredMessage[]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of history.slice(-HISTORY_LIMIT)) {
    const ids = m.cards.map((c) => cardRef(c)).join("; ");
    const body = m.role === "bot" ? plainText(m.text) : m.text;
    const text = ids ? `${body}\n[cards: ${ids}]` : body;
    if (!text.trim()) continue;
    const role = m.role === "user" ? "user" : "assistant";
    const prev = out.at(-1);
    if (prev && prev.role === role) prev.content = `${String(prev.content)}\n${text}`;
    else out.push({ role, content: text });
  }
  while (out[0]?.role === "assistant") out.shift();
  return out;
}

function cardRef(c: Card): string {
  switch (c.type) {
    case "shortlist": return `shortlist ${c.places.map((p) => `${p.placeId} «${p.title}» оценка ${p.score}`).join(", ")}`;
    case "place": return `place ${c.place.placeId} «${c.place.title}» оценка ${c.place.score}`;
    case "measure_offer": return `measure_offer ${c.placeId}`;
    case "measure_result": return `measure_result ${c.measurementId}`;
    case "passport": return `passport ${c.passport.passportId}`;
    default: return c.type;
  }
}

/** Ключ карточки для «уже показывали»: место, замер, паспорт. Вопросы и КП не повторяются по смыслу — их не трогаем. */
function cardKey(c: Card): string | undefined {
  switch (c.type) {
    case "place": return `place:${c.place.placeId}`;
    case "measure_result": return `measure:${c.measurementId}`;
    case "passport": return `passport:${c.passport.passportId}`;
    case "shortlist": return `shortlist:${c.places.map((p) => p.placeId).join(",")}`;
    default: return undefined;
  }
}

/**
 * Карточки, которых ещё не было на экране: повтор той же карточки места на каждый вопрос — шум (аудит #25).
 * В чате места карточка самого места уже стоит сводкой наверху.
 */
export function freshCards(cards: Card[], history: StoredMessage[], context?: ChatContext): Card[] {
  const seen = new Set<string>();
  for (const m of history.slice(-HISTORY_LIMIT)) if (m.role === "bot") for (const c of m.cards) { const k = cardKey(c); if (k) seen.add(k); }
  if (context) seen.add(`place:${context.placeId}`);
  const out: Card[] = [];
  for (const c of cards) {
    const k = cardKey(c);
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    out.push(c);
  }
  return out;
}

/** Числа, которые уже видел человек: карточки и проверенные ответы прошлых ходов («напомни, сколько конкурентов»). */
export function historyNumbers(history: StoredMessage[], into = new Set<number>(SCALE_NUMBERS)): Set<number> {
  for (const m of history) {
    if (m.role === "user") continue;
    collectNumbers(m.cards, into);
    for (const n of extractNumbers(m.text)) into.add(n);
  }
  return into;
}

export type LiveOrder = NonNullable<ToolOutput["order"]>;
/** Что успел собрать ход модели: на таймауте turn.ts отдаёт это, а не выбрасывает работу (аудит #16). */
export type LiveProgress = { cards: Card[]; orders: LiveOrder[]; text: string };
export const newProgress = (): LiveProgress => ({ cards: [], orders: [], text: "" });

/** Подтверждение заказа, сделанного инструментом: без него человек не узнает, что замер оформлен. */
export function orderText(orders: LiveOrder[], lang: Lang): string {
  return orders.map((o) => (o.duplicate
    ? t(lang, "orderDuplicate", { title: o.title, days: o.days, date: o.startDate })
    : t(lang, "scheduledIntro", { title: o.title, days: o.days, date: o.startDate }))).join(" ");
}

/**
 * Итог хода с моделью (и на таймауте — из собранного). Текст модели прошёл проверку — он главный, карточки только новые,
 * без запасной карточки правил, которая могла бы спорить с ответом. Текста нет: подтверждение заказа, на «почему?» —
 * доводы правил (flow), иначе шаблон по новым карточкам, иначе ответ правил целиком.
 */
export function composeLive(
  p: LiveProgress, flow: TurnResult,
  o: { lang: Lang; history: StoredMessage[]; context?: ChatContext; why?: boolean },
): TurnResult & { fromModel: boolean } {
  const cards = freshCards(p.cards, o.history, o.context);
  const confirm = orderText(p.orders, o.lang);
  if (p.text) {
    const mentions = p.orders.every((x) => p.text.includes(x.startDate) || /заказ|оформ|buyurtma|order/i.test(p.text));
    return { text: confirm && !mentions ? `${confirm} ${p.text}` : p.text, cards, fromModel: true };
  }
  const shown = cards.filter((c) => c.type !== "question");
  const body = o.why ? flow.text : shown.length ? narrate(shown, o.lang) : p.orders.length ? "" : flow.text;
  const text = [confirm, body].filter(Boolean).join(" ") || flow.text;
  const useFlowCards = !cards.length && !p.orders.length;
  return { text, cards: useFlowCards ? flow.cards : cards, fromModel: cards.length > 0 || p.orders.length > 0 };
}

/**
 * Свободный вопрос с инструментами. Инструменты одного шага — параллельно (несколько мест за раз укладываются в таймаут).
 * Всё собранное пишется в progress: если turn.ts оборвал ход по таймауту, он отдаёт карточки и подтверждение заказа.
 * Текст: только если каждая цифра есть в результатах инструментов, истории или сообщении; иначе "" (решает turn.ts).
 */
export async function liveTurn(client: LlmClient, input: Input, deps: ToolDeps, progress: LiveProgress = newProgress()): Promise<LiveProgress> {
  const { lang, signal } = input;
  const userText = input.action
    ? `${t(lang, "actionPrefix")}: ${JSON.stringify(input.action)}${input.message.trim() ? `\n${input.message}` : ""}`
    : input.message;
  const messages: Anthropic.MessageParam[] = [...historyMessages(input.history), { role: "user", content: userText }];
  const grounded = historyNumbers(input.history, new Set<number>([...SCALE_NUMBERS, ...extractNumbers(userText)]));
  const done = new Map<string, ToolOutput>(); // повтор того же вызова в этом ходе — без второго заказа/запроса
  let text = "";
  // «Мой адрес» с точкой: человек проверяет свой адрес — шорт-лист по другому району не подбираем (QA 20.12, M10).
  const ownAddress = input.slots?.mode === "address" && !!input.slots.point;
  const tools = (ownAddress ? TOOL_DEFS.filter((d) => d.name !== "find_shortlist" && d.name !== "parse_request") : TOOL_DEFS) as unknown as Anthropic.Tool[];
  // deep (Sonnet): разбор длиннее — 700 токенов обрезали ответ, и ход падал в шаблон (QA 20.12, M8).
  const maxTokens = input.model === SONNET ? 1600 : 700;

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await client.messages.create(
      { ...replyParams(input.model ?? HAIKU, maxTokens), system: systemPrompt(lang, input.slots, input.context, input.today, input.model === SONNET), tools, messages },
      { signal },
    );
    if (res.stop_reason !== "tool_use") {
      text = finishedText(res);
      break;
    }
    messages.push({ role: "assistant", content: res.content });
    const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const results = await Promise.all(uses.map(async (b): Promise<Anthropic.ToolResultBlockParam> => {
      const key = `${b.name}:${JSON.stringify(b.input)}`;
      try {
        const prev = done.get(key);
        const out = prev ?? await runTool(b.name, b.input, deps);
        if (!prev) {
          done.set(key, out);
          progress.cards.push(...out.cards);
          if (out.order) progress.orders.push(out.order);
        }
        collectNumbers(out.result, grounded);
        return { type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out.result) };
      } catch (e) {
        return { type: "tool_result", tool_use_id: b.id, is_error: true, content: e instanceof Error ? e.message : String(e) };
      }
    }));
    messages.push({ role: "user", content: results });
  }

  // Предложение с цифрой, которой нет ни в инструментах, ни в истории, ни в сообщении, молча выбрасываем; служебные фразы
  // («не сверял цифры», «уточню у специалистов») — тоже. Проверка не озвучивается и модели не пересказывается (QA 20.12, C2).
  progress.text = cleanModelText(text, (n) => grounded.has(n), extractNumbers);
  return progress;
}

/** Вывод одной строкой (Haiku по числам); цифры вне переданных → undefined (остаётся шаблонный verdict). */
export async function modelVerdict(client: LlmClient, d: PlaceDetail, lang: Lang, signal?: AbortSignal): Promise<string | undefined> {
  const facts = {
    title: d.title, score: d.score, components: d.components.map((c) => ({ label: c.label, value: c.value })),
    facts: d.sections.flatMap((s) => s.facts.map((f) => ({ label: f.label, value: f.value, tag: f.tag?.text, ...(WEIGHTED_FACT_RE.test(f.label) ? { weighted: "not a count" } : {}) }))),
  };
  const res = await client.messages.create(
    { ...replyParams(HAIKU, 120), system: lineSystemPrompt(lang), messages: [{ role: "user", content: JSON.stringify(facts) }] },
    { signal },
  );
  const line = finishedText(res);
  if (!line) return undefined;
  const allowed = collectNumbers(facts);
  return extractNumbers(line).every((n) => allowed.has(n)) ? line : undefined;
}


/** Haiku извлекает слоты (docs/09 фаза 1); заполняет только пустые, числа и адрес обязаны быть в тексте. */
export async function haikuSlots(client: LlmClient, text: string, slots: Slots, pending: string | undefined, lang: Lang, signal?: AbortSignal): Promise<Slots> {
  const res = await client.messages.create(
    {
      model: HAIKU, max_tokens: 300, system: extractSystemPrompt(lang, pending),
      tools: [SET_SLOTS as unknown as Anthropic.Tool], tool_choice: { type: "tool", name: "set_slots" },
      messages: [{ role: "user", content: text }],
    },
    { signal },
  );
  const use = res.content.find((b) => b.type === "tool_use");
  if (!use || use.type !== "tool_use") return slots;
  const x = use.input as Record<string, unknown>;
  const nums = spokenNumbers(text);
  const num = (v: unknown) => (typeof v === "number" && nums.has(v) ? v : undefined);
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const out: Slots = { ...slots };
  if (!out.mode && typeof x.mode === "string" && x.mode !== "pick") out.mode = x.mode as Slots["mode"];
  if ((out.format === undefined || out.format === "other") && typeof x.format === "string") out.format = x.format as Slots["format"];
  if (!out.area && Array.isArray(x.districts) && x.districts.length) out.area = x.districts as string[];
  else if (!out.area && x.any_area === true) out.area = "any";
  if (!out.address && typeof x.address === "string" && norm(text).includes(norm(x.address)) && x.address.length >= 4) out.address = x.address;
  // Сумма в сумах — не доллары: «8 000 000 сум» модель вписывала как $8 000 000. Сумы переводят правила (detectMoney).
  const rent = UZS_RE.test(text) ? undefined : num(x.rent_max_usd);
  if (!out.rentBudget && rent) out.rentBudget = { maxUsd: rent };
  const sqm = num(x.sqm_max);
  if (!out.sqm && sqm) out.sqm = { max: sqm };
  if (!out.hours && typeof x.hours === "string") out.hours = x.hours as Slots["hours"];
  const area = num(x.area_m2);
  if (!out.areaM2 && area) out.areaM2 = area;
  if (!out.freeFrom && typeof x.free_from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.free_from)) out.freeFrom = x.free_from;
  return SlotsSchema.parse(out);
}

/** Текст ответа по результату анализа (1–2 предложения, «вы»). Цифра не из результата → undefined (остаётся шаблон). */
/** Текст КП (amal-patch-02): Sonnet по профилю и тарифам; лишняя цифра — остаётся шаблон. */
export async function modelSales(client: LlmClient, input: { profile: unknown; offer: unknown }, fallback: string, lang: Lang, signal?: AbortSignal): Promise<string | undefined> {
  const res = await client.messages.create(
    { ...replyParams(HAIKU, 400), system: salesPrompt(lang), messages: [{ role: "user", content: JSON.stringify({ ...input, draft: fallback }) }] },
    { signal },
  );
  const line = finishedText(res);
  if (!line) return undefined;
  const allowed = collectNumbers(input);
  for (const n of extractNumbers(fallback)) allowed.add(n);
  return cleanModelText(line, (n) => allowed.has(n), extractNumbers) || undefined;
}

export async function modelSay(client: LlmClient, analyzed: unknown, fallback: string, lang: Lang, model: string, signal?: AbortSignal): Promise<string | undefined> {
  const res = await client.messages.create(
    { ...replyParams(model, 200), system: sayPrompt(lang), messages: [{ role: "user", content: JSON.stringify({ result: analyzed, draft: fallback }, withoutIds) }] },
    { signal },
  );
  const line = finishedText(res);
  if (!line) return undefined;
  const allowed = collectNumbers(analyzed);
  for (const n of extractNumbers(fallback)) allowed.add(n);
  return cleanModelText(line, (n) => allowed.has(n), extractNumbers) || undefined;
}
