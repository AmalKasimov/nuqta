// Интервью вместо анкеты (docs/09): слоты, обязательные по режиму, один вопрос за ход, максимум 4 вопроса до результата.
// Чистая логика без LLM: извлечение правилами + применение ответов-чипсов. Haiku дополняет извлечение в live.ts.
import type { Card, ChatSlotsEvent, Format, Lang, ParsedField, ShortlistRequest, Slots } from "@nuqta/contracts";
import { Format as FormatSchema } from "@nuqta/contracts";
import { ANY_AREA_RE, FORMAT_EXTRA, HOURS_WORDS, INTERVIEW, MODE_WORDS, SQM_RE } from "./prompts/interview-text";
import { FORMAT_WORDS } from "./prompts/lexicon";
import { detectDistricts, detectMoney } from "./parse";
import { DONT_KNOW_RE, normApostrophes } from "./text";

export type SlotName = "format" | "area" | "address" | "rentBudget" | "sqm" | "hours" | "areaM2" | "freeFrom";
export const MAX_QUESTIONS = 4;

/** Слоты, которые спрашиваем, по режиму: обязательные + (для подбора) площадь, если влезает в 4 вопроса. */
export function plan(mode: NonNullable<Slots["mode"]>): { required: SlotName[]; optional: SlotName[] } {
  switch (mode) {
    // docs/09 (Ilian 22:07): «Мой адрес» тоже доспрашивает аренду, площадь и часы — что не сказано, в пределах 4 вопросов.
    case "address": return { required: ["address", "format"], optional: ["rentBudget", "sqm", "hours"] };
    case "landlord": return { required: ["address", "areaM2", "freeFrom"], optional: [] };
    default: return { required: ["format", "area", "rentBudget"], optional: ["sqm"] };
  }
}

const isFilled = (s: Slots, k: SlotName) => s[k] !== undefined && !(k === "format" && s.format === "other");

export function progress(slots: Slots, phase: ChatSlotsEvent["phase"]): ChatSlotsEvent {
  const { required, optional } = plan(slots.mode ?? "pick");
  const all = [...required, ...optional];
  return { slots, filled: all.filter((k) => isFilled(slots, k)).length, total: all.length, phase };
}

/** Следующий слот для вопроса или null — пора анализировать. asked — сколько вопросов уже задано в этом интервью. */
export function nextSlot(slots: Slots, asked: number, skipped: ReadonlySet<string> = new Set()): SlotName | null {
  const { required, optional } = plan(slots.mode ?? "pick");
  // «Не знаю» на вопрос — слот пропущен, второй раз не спрашиваем (формат и адрес без замены не пропускаются).
  const open = (k: SlotName) => !isFilled(slots, k) && !(SKIPPABLE.has(k) && skipped.has(k));
  const missing = required.find(open);
  if (missing) return asked >= MAX_QUESTIONS ? null : missing;
  // Необязательное спрашиваем, только если уже идёт диалог (не тормозим полный первый запрос) и вопросов меньше 3.
  const opt = optional.find(open);
  if (!opt) return null;
  if (slots.mode === "address") return asked < MAX_QUESTIONS ? opt : null;
  return asked >= 1 && asked < MAX_QUESTIONS - 1 ? opt : null;
}

/** Слоты, которые можно пропустить «не знаю»: без них анализ всё равно возможен. */
export const SKIPPABLE: ReadonlySet<SlotName> = new Set<SlotName>(["area", "rentBudget", "sqm", "hours"]);
/** Значение чипсы «Не знаю». */
export const SKIP_VALUE = "skip";

/** Все обязательные заполнены (без них анализ невозможен: формат и где). */
export function canAnalyze(slots: Slots): boolean {
  const mode = slots.mode ?? "pick";
  if (mode === "landlord") return !!slots.address && !!slots.areaM2 && !!slots.freeFrom;
  if (mode === "address") return !!slots.point && isFilled(slots, "format");
  return isFilled(slots, "format");
}

function range(v: string): { min?: number; max?: number } {
  const [a, b] = v.split("-");
  const min = a ? Number(a) : undefined, max = b ? Number(b) : undefined;
  return { ...(min ? { min } : {}), ...(max ? { max } : {}) };
}

/** Ответ чипсой (action answer {slot, value}) → слоты. */
export function applyAnswer(slots: Slots, slot: string, value: string): Slots {
  const s = { ...slots };
  if (value === SKIP_VALUE) return s; // пропуск учитывает flow (skippedSlots), слот остаётся пустым
  switch (slot) {
    case "format":
      if (value === "other" || FormatSchema.safeParse(value).success) s.format = value as Format | "other";
      break;
    case "area":
      s.area = value === "any" ? "any" : [value];
      break;
    case "address":
      if (value === "pick") { s.mode = "pick"; delete s.address; delete s.point; }
      else s.address = value;
      break;
    case "rentBudget": {
      const r = range(value);
      s.rentBudget = { ...(r.min ? { minUsd: r.min } : {}), ...(r.max ? { maxUsd: r.max } : {}) };
      break;
    }
    case "sqm": s.sqm = range(value); break;
    case "hours": if (["morning", "day", "evening", "24h"].includes(value)) s.hours = value as Slots["hours"]; break;
    case "areaM2": if (Number(value) > 0) s.areaM2 = Number(value); break;
    case "freeFrom": if (/^\d{4}-\d{2}-\d{2}$/.test(value)) s.freeFrom = value; break;
  }
  return s;
}

const NEGATED_RE = /(?:^|[\s,(])(?:не|нет|без)\s+$/i;
/** Форматы, названные в тексте, в порядке упоминания; «не X» / «X emas» — не в счёт. */
export function namedFormats(rawText: string): (Format | "other")[] {
  const text = normApostrophes(rawText);
  const rules = [
    ...(Object.keys(FORMAT_WORDS) as Format[]).map((f) => ({ re: FORMAT_WORDS[f], value: f as Format | "other" })),
    ...FORMAT_EXTRA.map((x) => ({ re: x.re, value: x.value as Format | "other" })),
  ];
  const hits: { at: number; value: Format | "other" }[] = [];
  for (const r of rules) {
    const m = new RegExp(r.re.source, r.re.flags.replace("g", "")).exec(text);
    if (!m) continue;
    const negated = NEGATED_RE.test(text.slice(0, m.index)) || /^\p{L}*\s+emas/iu.test(text.slice(m.index));
    if (!negated) hits.push({ at: m.index, value: r.value });
  }
  return [...new Set(hits.sort((a, b) => a.at - b.at).map((h) => h.value))];
}

/** Сумма без слова «аренда» не больше этой — месячная аренда, а не вложения в бизнес. */
const RENT_LIKE_USD = 2_000;
const INVEST_RE = /бюджет|вложени|инвест|на\s+открыти|средн\p{L}*\s+чек|чек\s|sarmoya|o'rtacha\s+chek|invest|capital|average\s+(?:check|spend)/iu;

/** Извлечение правилами. pending — слот, о котором спрашивали последним (число без слов «аренда» относим к нему). */
export function extractRules(rawText: string, slots: Slots, pending?: string): Slots {
  const text = normApostrophes(rawText);
  const s: Slots = { ...slots };
  if (!s.mode) {
    if (MODE_WORDS.landlord.test(text)) s.mode = "landlord";
    else if (MODE_WORDS.address.test(text)) s.mode = "address";
  }
  // Названные форматы без отрицаемых («не кофейня, а аптека» → аптека). Один — человек сменил бизнес
  // («а если ресторан?») и он главнее прежнего; несколько — не гадаем, прежний формат не трогаем.
  const named = namedFormats(text);
  const fmt = named[0];
  if (fmt && (s.format === undefined || s.format === "other" || named.length === 1)) s.format = fmt;
  const districts = detectDistricts(text);
  if (districts.length) s.area = districts;
  // «Не знаю» на вопрос про аренду — не «подберите район» (QA 20.12, M2): «любой район» только на вопрос о районе или без вопроса.
  else if (ANY_AREA_RE.test(text) && (pending === "area" || (!pending && !s.area))) s.area = "any";
  const { budget, rent } = detectMoney(text);
  if (rent !== undefined) s.rentBudget = { maxUsd: rent };
  // «аптека до 5 млн сум»: такая сумма — аренда в месяц, на открытие её не хватит. «до $10k» — вложения, про аренду спросим.
  else if (budget !== undefined && (pending === "rentBudget" || (!s.rentBudget && budget <= RENT_LIKE_USD && !INVEST_RE.test(text)))) s.rentBudget = { maxUsd: budget };
  const sqm = SQM_RE.exec(text)?.[1];
  if (sqm) {
    if (s.mode === "landlord") s.areaM2 = Number(sqm);
    else s.sqm = { max: Number(sqm) };
  } else if (pending === "areaM2" && /^\s*\d{2,4}\s*$/.test(text)) s.areaM2 = Number(text.trim());
  const hours = HOURS_WORDS.find((h) => h.re.test(text))?.value;
  if (hours) s.hours = hours;
  if (pending === "address" && DONT_KNOW_RE.test(text) && !s.address) { s.mode = "pick"; delete s.point; }
  else if (pending === "address" && text.trim().length >= 4 && !s.address) s.address = text.trim();
  const date = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text)?.[1];
  if (date && (s.mode === "landlord" || pending === "freeFrom")) s.freeFrom = date;
  return s;
}

/**
 * Адрес, названный текстом посреди диалога: «нет, у меня свой адрес: Амира Темура 15», «по адресу ул. Катартал, 12».
 * Только с номером дома — «мой адрес» без адреса не в счёт.
 */
export function addressInText(raw: string): string | undefined {
  const text = normApostrophes(raw).trim();
  const after = /(?:адрес\p{L}*|manzil\p{L}*)\s*(?:[:—–-]|это|—)?\s*([^\n]{4,80})$/iu.exec(text)?.[1];
  const street = /((?:ул\.?|улица|проспект|пр-т|переулок|пер\.|массив|квартал|кв-л)\s*[\p{L}\d .'-]{2,40}?,?\s*\d{1,4}\s*\p{L}?|[\p{L}' .-]{3,40}\s+(?:ko'chasi|кўчаси|ko'cha)\s*,?\s*\d{1,4}\s*\p{L}?)(?=$|[\s,.;!?])/iu.exec(text)?.[1];
  const hit = (after ?? street)?.trim().replace(/[.!?]+$/, "");
  return hit && /\d/.test(hit) ? hit : undefined;
}

/** Дата «С какого числа свободно» / «Когда начать замер» — от текущей даты (lib/clock). */
function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function plusDays(d: Date, n: number): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));
}
/** Сегодня по Ташкенту (UTC+5, без перехода на летнее время): в 23:00 UTC там уже завтра. */
export function tashkentToday(now: Date): Date {
  const t = new Date(now.getTime() + 5 * 3600_000);
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));
}
/** Чипсы даты начала замера: с завтрашнего дня по Ташкенту; «С понедельника» — если понедельник не завтра и не послезавтра. */
export function startDateChips(now: Date, lang: Lang) {
  const t = INTERVIEW[lang].startDate;
  const today = tashkentToday(now);
  const toMonday = ((8 - today.getUTCDay()) % 7) || 7;
  const chips = [
    { label: t.tomorrow, value: iso(plusDays(today, 1)) },
    { label: t.dayAfter, value: iso(plusDays(today, 2)) },
  ];
  // Завтра понедельник — «С понедельника» был бы второй «Завтра» (QA 20.12): берём следующий понедельник.
  chips.push({ label: t.monday, value: iso(plusDays(today, toMonday <= 2 ? toMonday + 7 : toMonday)) });
  return chips;
}

export function questionCard(id: string, slot: SlotName, lang: Lang, today: Date, opts: { retryAddress?: boolean; addressOptions?: string[]; otherFormat?: boolean; formatSkip?: string } = {}): Card {
  const d = INTERVIEW[lang];
  if (slot === "freeFrom") {
    const nextMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
    const in3 = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 3, today.getUTCDate()));
    return { type: "question", id, slot, text: d.freeFrom.text, allowFree: true, options: [
      { label: d.freeFrom.now, value: iso(today) }, { label: d.freeFrom.nextMonth, value: iso(nextMonth) }, { label: d.freeFrom.in3Months, value: iso(in3) },
    ] };
  }
  const q = d[slot];
  if (slot === "address" && opts.addressOptions?.length) {
    // Несколько похожих улиц — кнопками, человек выбирает свою, а не гадает, как написать.
    return { type: "question", id, slot, text: d.addressPick, allowFree: true, options: opts.addressOptions.map((o) => ({ label: o, value: o })) };
  }
  const text = slot === "address" && opts.retryAddress ? d.addressRetry
    : slot === "format" && opts.formatSkip ? opts.formatSkip
    : slot === "format" && opts.otherFormat ? d.formatOther : q.text;
  const base = slot === "format" && (opts.otherFormat || opts.formatSkip) ? q.options.filter((o) => o.value !== "other") : q.options;
  // «Не знаю» — чипсой у вопросов, которые можно пропустить (у района своя «подберите»).
  const options = SKIPPABLE.has(slot) && slot !== "area" ? [...base, { label: d.skip, value: SKIP_VALUE }] : base;
  return { type: "question", id, slot, text, options, allowFree: true };
}

export function startDateCard(id: string, lang: Lang, today: Date, ctx: { placeId: string; days: number }): Card {
  return {
    type: "question", id, slot: "startDate", text: INTERVIEW[lang].startDate.text, allowFree: false,
    options: startDateChips(today, lang).map((c) => ({ ...c, value: `${c.value}|${ctx.placeId}|${ctx.days}` })),
  };
}

export function simulateCard(id: string, lang: Lang, measurementId: string): Card {
  const s = INTERVIEW[lang].simulate;
  return { type: "question", id, slot: "simulate", text: s.text, allowFree: false, options: [{ label: s.button, value: measurementId }] };
}

export function toShortlistRequest(s: Slots): ShortlistRequest | null {
  if (!s.format || s.format === "other") return null;
  return {
    format: s.format,
    ...(Array.isArray(s.area) ? { districts: s.area } : {}),
    ...(s.rentBudget?.maxUsd ? { rentMaxUsd: s.rentBudget.maxUsd } : {}),
    ...(s.point && s.mode !== "pick" ? { near: { ...s.point, radiusM: 1000 } } : {}),
  };
}

/** «Понял так» из слотов. */
export function parsedFields(s: Slots): ParsedField[] {
  const f = (key: ParsedField["key"], value: ParsedField["value"]): ParsedField => ({ key, value, origin: "from_text", confirmed: true });
  const out: ParsedField[] = [];
  if (s.format && s.format !== "other") out.push(f("format", s.format));
  if (Array.isArray(s.area)) out.push(f("districts", s.area));
  if (s.rentBudget?.maxUsd) out.push(f("rent_max_usd", s.rentBudget.maxUsd));
  if (s.hours) out.push(f("hours", s.hours));
  return out;
}
