// Живой режим: Claude с tool use. Инструменты исполняются через DataSource, карточки строит бэкенд.
import type Anthropic from "@anthropic-ai/sdk";
import type { Card, CardAction, Lang, PlaceDetail } from "@nuqta/contracts";
import { narrate } from "./narrate";
import { collectNumbers, extractNumbers } from "./numbers";
import { lineSystemPrompt, systemPrompt } from "./prompts/system";
import { t } from "./prompts/strings";
import type { StoredMessage } from "./store";
import { runTool, TOOL_DEFS, type ToolDeps } from "./tools";
import type { TurnResult } from "./scripted";

export const SONNET = "claude-sonnet-5-5";
export const HAIKU = "claude-haiku-5-5";
const MAX_STEPS = 8;
const HISTORY_LIMIT = 12;

/** Минимум от Anthropic SDK, который нам нужен (в тестах подменяется моком). */
export type LlmClient = {
  messages: { create(body: Anthropic.MessageCreateParamsNonStreaming, opts?: { signal?: AbortSignal }): Promise<Anthropic.Message> };
};

type Input = { message: string; action?: CardAction; history: StoredMessage[]; lang: Lang; signal?: AbortSignal };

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
      { model: SONNET, max_tokens: 700, system: systemPrompt(lang), tools: TOOL_DEFS as unknown as Anthropic.Tool[], messages },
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

/** Одна короткая строка Haiku по числам места; цифры вне переданных → null (берём verdict из данных). */
export async function haikuVerdict(client: LlmClient, d: PlaceDetail, lang: Lang, signal?: AbortSignal): Promise<string | undefined> {
  const facts = { title: d.title, score: d.score, components: d.components.map((c) => ({ label: c.label, value: c.value })) };
  const res = await client.messages.create(
    { model: HAIKU, max_tokens: 120, system: lineSystemPrompt(lang), messages: [{ role: "user", content: JSON.stringify(facts) }] },
    { signal },
  );
  const line = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
  if (!line) return undefined;
  const allowed = collectNumbers(facts);
  return extractNumbers(line).every((n) => allowed.has(n)) ? line : undefined;
}
