// Живой режим: Claude с tool use. Инструменты исполняются через DataSource, карточки строит бэкенд.
import type Anthropic from "@anthropic-ai/sdk";
import type { Card, CardAction, Lang, PlaceDetail, Slots } from "@nuqta/contracts";
import { Format, Slots as SlotsSchema } from "@nuqta/contracts";
import { DISTRICTS } from "./prompts/lexicon";
import { narrate } from "./narrate";
import { collectNumbers, extractNumbers } from "./numbers";
import { extractSystemPrompt, lineSystemPrompt, sayPrompt, systemPrompt } from "./prompts/system";
import { t } from "./prompts/strings";
import type { StoredMessage } from "./store";
import { runTool, TOOL_DEFS, type ToolDeps } from "./tools";
export type TurnResult = { text: string; cards: Card[] };

export const SONNET = "claude-sonnet-5-5";
export const HAIKU = "claude-haiku-5-5";
export const OPUS = "claude-opus-5-5";
const MAX_STEPS = 8;
const HISTORY_LIMIT = 12;

/** Минимум от Anthropic SDK, который нам нужен (в тестах подменяется моком). */
export type LlmClient = {
  messages: { create(body: Anthropic.MessageCreateParamsNonStreaming, opts?: { signal?: AbortSignal }): Promise<Anthropic.Message> };
};

type Input = { message: string; action?: CardAction; history: StoredMessage[]; lang: Lang; signal?: AbortSignal; model?: string; slots?: Slots };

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
  const grounded = new Set<number>(extractNumbers(userText));
  let text = "";

  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await client.messages.create(
      { model: input.model ?? SONNET, max_tokens: 700, system: systemPrompt(lang, input.slots), tools: TOOL_DEFS as unknown as Anthropic.Tool[], messages },
      { signal },
    );
    const textParts = res.content.flatMap((b) => (b.type === "text" ? [b.text] : []));
    if (res.stop_reason !== "tool_use") {
      text = textParts.join("").trim();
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

/** Вывод одной строкой (docs/09: Sonnet по числам); цифры вне переданных → undefined (остаётся шаблонный verdict). */
export async function modelVerdict(client: LlmClient, d: PlaceDetail, lang: Lang, signal?: AbortSignal): Promise<string | undefined> {
  const facts = {
    title: d.title, score: d.score, components: d.components.map((c) => ({ label: c.label, value: c.value })),
    facts: d.sections.flatMap((s) => s.facts.map((f) => ({ label: f.label, value: f.value, tag: f.tag?.text }))),
  };
  const res = await client.messages.create(
    { model: SONNET, max_tokens: 120, system: lineSystemPrompt(lang), messages: [{ role: "user", content: JSON.stringify(facts) }] },
    { signal },
  );
  const line = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
  if (!line) return undefined;
  const allowed = collectNumbers(facts);
  return extractNumbers(line).every((n) => allowed.has(n)) ? line : undefined;
}

const SET_SLOTS = {
  name: "set_slots",
  description: "Записать слоты, которые явно есть в сообщении. Чего нет в тексте — не заполнять.",
  input_schema: {
    type: "object",
    properties: {
      mode: { type: "string", enum: ["pick", "address", "landlord"], description: "landlord — человек сдаёт помещение; address — проверить свой адрес; pick — подобрать место" },
      format: { type: "string", enum: [...Format.options, "other"] },
      districts: { type: "array", items: { type: "string", enum: DISTRICTS.map((d) => d.name) } },
      any_area: { type: "boolean", description: "человек просит подобрать район сам" },
      address: { type: "string", description: "адрес или ориентир дословно из текста" },
      rent_max_usd: { type: "number" },
      sqm_max: { type: "number" },
      hours: { type: "string", enum: ["morning", "day", "evening", "24h"] },
      area_m2: { type: "number", description: "площадь помещения арендодателя" },
      free_from: { type: "string", description: "YYYY-MM-DD, если дата названа" },
    },
  },
} as const;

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
  const nums = new Set(extractNumbers(text));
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
export async function modelSay(client: LlmClient, analyzed: unknown, fallback: string, lang: Lang, model: string, signal?: AbortSignal): Promise<string | undefined> {
  const res = await client.messages.create(
    { model, max_tokens: 200, system: sayPrompt(lang), messages: [{ role: "user", content: JSON.stringify({ result: analyzed, draft: fallback }) }] },
    { signal },
  );
  const line = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
  if (!line) return undefined;
  const allowed = collectNumbers(analyzed);
  for (const n of extractNumbers(fallback)) allowed.add(n);
  return extractNumbers(line).every((n) => allowed.has(n)) ? line : undefined;
}
