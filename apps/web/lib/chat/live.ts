// Живой режим: Claude с tool use. Инструменты исполняются через DataSource, карточки строит бэкенд.
import type Anthropic from "@anthropic-ai/sdk";
import type { Card, CardAction, Lang, PlaceDetail, Slots } from "@nuqta/contracts";
import { Slots as SlotsSchema } from "@nuqta/contracts";
import { narrate } from "./narrate";
import { collectNumbers, extractNumbers, SCALE_NUMBERS, spokenNumbers } from "./numbers";
import { extractSystemPrompt, lineSystemPrompt, salesPrompt, sayPrompt, systemPrompt } from "./prompts/system";
import { t } from "./prompts/strings";
import type { StoredMessage } from "./store";
import { runTool, TOOL_DEFS, type ToolDeps } from "./tools";
import { SET_SLOTS } from "./prompts/tool-defs";
export type TurnResult = { text: string; cards: Card[] };

export const SONNET = "claude-sonnet-5-5";
export const HAIKU = "claude-haiku-5-5";
export const OPUS = "claude-opus-5-5";

/**
 * Короткие ответы без раздумий: Sonnet 5.5 и Opus 5.5 по умолчанию думают и съедают max_tokens (пустой или обрезанный текст).
 * Sonnet: thinking between_tools. Opus: adaptive + effort low и запас токенов на раздумья.
 */
export function replyParams(model: string, maxTokens: number): { model: string; max_tokens: number } {
  if (model === OPUS) return { model, max_tokens: maxTokens + 2000, thinking: { type: "adaptive" }, output_config: { effort: "low" } } as never;
  if (model === SONNET) return { model, max_tokens: maxTokens, thinking: { type: "between_tools" } } as never;
  // Haiku 5.5 тоже думает по умолчанию (effort medium) и съедал короткие ответы: effort low + запас.
  if (model === HAIKU) return { model, max_tokens: maxTokens + 1000, output_config: { effort: "low" } } as never;
  return { model, max_tokens: maxTokens };
}
/** Технические id (measurementId, placeId, …) модели не нужны: без них она их и не перескажет. */
const withoutIds = (key: string, value: unknown) => (/^(id|\w+Id)$/.test(key) ? undefined : value);
/** Текст ответа, только если модель закончила сама (не упёрлась в лимит). */
const finishedText = (res: Anthropic.Message): string =>
  res.stop_reason === "max_tokens" ? "" : res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
const MAX_STEPS = 5; // ходов с инструментами за одно сообщение: потолок расхода токенов
const HISTORY_LIMIT = 12;

/** Минимум от Anthropic SDK, который нам нужен (в тестах подменяется моком). */
export type LlmClient = {
  messages: { create(body: Anthropic.MessageCreateParamsNonStreaming, opts?: { signal?: AbortSignal }): Promise<Anthropic.Message> };
};

type Input = { message: string; action?: CardAction; history: StoredMessage[]; lang: Lang; signal?: AbortSignal; model?: string; slots?: Slots; context?: { placeId: string; measurementId?: string } };

function historyMessages(history: StoredMessage[]): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of history.slice(-HISTORY_LIMIT)) {
    const ids = m.cards.map((c) => cardRef(c)).join("; ");
    const text = ids ? `${m.text}\n[cards: ${ids}]` : m.text;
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
    case "shortlist": return `shortlist ${c.places.map((p) => p.placeId).join(",")}`;
    case "place": return `place ${c.place.placeId}`;
    case "measure_offer": return `measure_offer ${c.placeId}`;
    case "measure_result": return `measure_result ${c.measurementId}`;
    case "passport": return `passport ${c.passport.passportId}`;
    default: return c.type;
  }
}

export async function liveTurn(client: LlmClient, input: Input, deps: ToolDeps): Promise<TurnResult> {
  const { lang, signal } = input;
  const userText = input.action
    ? `${t(lang, "actionPrefix")}: ${JSON.stringify(input.action)}${input.message.trim() ? `\n${input.message}` : ""}`
    : input.message;
  const messages: Anthropic.MessageParam[] = [...historyMessages(input.history), { role: "user", content: userText }];
  const cards: Card[] = [];
  const grounded = new Set<number>([...SCALE_NUMBERS, ...extractNumbers(userText)]);
  let text = "";

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await client.messages.create(
      { ...replyParams(input.model ?? SONNET, 700), system: systemPrompt(lang, input.slots, input.context), tools: TOOL_DEFS as unknown as Anthropic.Tool[], messages },
      { signal },
    );
    const textParts = res.content.flatMap((b) => (b.type === "text" ? [b.text] : []));
    if (res.stop_reason !== "tool_use") {
      text = res.stop_reason === "max_tokens" ? "" : textParts.join("").trim();
      break;
    }
    messages.push({ role: "assistant", content: res.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const b of res.content) {
      if (b.type !== "tool_use") continue;
      try {
        const out = await runTool(b.name, b.input, deps);
        cards.push(...out.cards);
        collectNumbers(out.result, grounded);
        results.push({ type: "tool_result", tool_use_id: b.id, content: JSON.stringify(out.result) });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: b.id, is_error: true, content: e instanceof Error ? e.message : String(e) });
      }
    }
    messages.push({ role: "user", content: results });
    if (step === MAX_STEPS - 1) text = t(lang, "tooManySteps");
  }

  // Цифра в тексте, которой нет в результатах инструментов, → шаблонный текст по карточкам.
  const bad = extractNumbers(text).some((n) => !grounded.has(n));
  if (bad || !text) text = cards.length ? narrate(cards, lang) : bad ? t(lang, "ungrounded") : t(lang, "genericIntro");
  return { text, cards };
}

/** Вывод одной строкой (Haiku по числам); цифры вне переданных → undefined (остаётся шаблонный verdict). */
export async function modelVerdict(client: LlmClient, d: PlaceDetail, lang: Lang, signal?: AbortSignal): Promise<string | undefined> {
  const facts = {
    title: d.title, score: d.score, components: d.components.map((c) => ({ label: c.label, value: c.value })),
    facts: d.sections.flatMap((s) => s.facts.map((f) => ({ label: f.label, value: f.value, tag: f.tag?.text }))),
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
  const rent = num(x.rent_max_usd);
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
    { ...replyParams(SONNET, 400), system: salesPrompt(lang), messages: [{ role: "user", content: JSON.stringify({ ...input, draft: fallback }) }] },
    { signal },
  );
  const line = finishedText(res);
  if (!line) return undefined;
  const allowed = collectNumbers(input);
  for (const n of extractNumbers(fallback)) allowed.add(n);
  return extractNumbers(line).every((n) => allowed.has(n)) ? line : undefined;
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
  return extractNumbers(line).every((n) => allowed.has(n)) ? line : undefined;
}
