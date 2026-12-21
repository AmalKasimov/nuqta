// Инструменты Claude = функции docs/08 §2 поверх DataSource. Возвращают JSON для Claude и карточки для клиента.
import type { Card, Format, Lang, PlaceDetail } from "@nuqta/contracts";
import { ShortlistRequest, Format as FormatSchema, MeasureDays } from "@nuqta/contracts";
import { MIN_DAYS } from "@nuqta/measure";
import { z } from "zod";
import type { DataSource } from "@/lib/data";
import * as cards from "./cards";
import { simulateCard } from "./interview";
import { orderOnce, orderProblem } from "./order";
import { parseRequest, type Geocoder } from "./parse";
import { t } from "./prompts/strings";
export { TOOL_DEFS } from "./prompts/tool-defs";

export type ToolDeps = {
  data: DataSource; sessionId: string; lang: Lang; newId: () => string; geocode?: Geocoder;
  /** Формат треда/интервью: get_place и compare без format считают под него, а не молча под кофейню. */
  format?: Format;
  /** Сегодня (lib/clock): заказ в прошлом не принимаем. */
  today?: Date;
};
export type ToolOutput = { result: unknown; cards: Card[]; order?: { placeId: string; days: number; startDate: string; measurementId: string; title: string; duplicate: boolean } };

/** Без формата оценку не считаем: модель получает ошибку и спрашивает человека. */
function needFormat(f: Format | undefined): Format {
  if (!f) throw new Error("format unknown: ask the user which business (coffee, lavash, pharmacy, minimarket) before scoring");
  return f;
}

const HOUR0 = 7; // hourly[0] = 07:00 (@nuqta/measure HOURS)
const hourLabel = (i: number) => `${String(HOUR0 + i).padStart(2, "0")}:00`;
/** Почасовые ряды с подписями часов: модель видит «12:00: 949», а не безымянный индекс. */
export function labelHours(row: (number | null)[]): Record<string, number | null> {
  return Object.fromEntries(row.map((v, i) => [hourLabel(i), v]));
}

/** Взвешенное по расстоянию число соседей (сырое значение компоненты оценки) — не количество мест в радиусе. */
export const WEIGHTED_FACT_RE = /с\s+учётом\s+расстояния|с\s+учетом\s+расстояния|masofa\s+hisobga|distance-weighted/i;
/**
 * Место для модели: у каждого факта соседей пометка, что это — счёт в радиусе (count) или взвешенное значение (weighted).
 * Иначе модель называла взвешенное 8 «в 500 м 8 конкурентов», когда в 500 м их 6 (QA 20.12, M5).
 */
export function placeForModel(d: PlaceDetail): unknown {
  return {
    ...d,
    sections: d.sections.map((s) => ({
      ...s,
      facts: s.facts.map((f) => (WEIGHTED_FACT_RE.test(f.label)
        ? { ...f, kind: "weighted", note: "distance-weighted score input, NOT a number of places; never say «в N м» / «N metr ichida» with it" }
        : /\d+\s*(?:м|m)(?![\p{L}])/u.test(f.label) ? { ...f, kind: "count_in_radius" } : f)),
    })),
  };
}

const FormatArg = FormatSchema;
const inputs = {
  parse_request: z.object({ text: z.string().min(1) }),
  find_shortlist: ShortlistRequest,
  get_place: z.object({ placeId: z.string().min(1), format: FormatArg.optional() }),
  compare: z.object({ ids: z.array(z.string()).min(2).max(4), format: FormatArg.optional() }),
  offer_measurement: z.object({ placeId: z.string().min(1) }),
  order_measurement: z.object({ placeId: z.string().min(1), days: MeasureDays, startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  get_measurement: z.object({ measurementId: z.string().min(1) }),
  start_passport: z.object({ address: z.string().min(1), areaM2: z.number().positive(), freeFrom: z.string().min(1), lat: z.number().optional(), lon: z.number().optional() }),
} as const;

export type ToolName = keyof typeof inputs;
export const TOOL_NAMES = Object.keys(inputs) as ToolName[];

export async function runTool(name: string, rawInput: unknown, deps: ToolDeps): Promise<ToolOutput> {
  const { data, sessionId, lang, newId } = deps;
  switch (name) {
    case "parse_request": {
      const { text } = inputs.parse_request.parse(rawInput);
      const r = await parseRequest(text, lang, deps.geocode);
      return { result: r, cards: [cards.parsedCard(newId(), r), ...cards.questionCards(newId, r)] };
    }
    case "find_shortlist": {
      const req = inputs.find_shortlist.parse(rawInput);
      const r = await data.findShortlist(sessionId, req, lang);
      return { result: r, cards: [cards.shortlistCard(newId(), req.format, r)] };
    }
    case "get_place": {
      const { placeId, format } = inputs.get_place.parse(rawInput);
      const d = await data.getPlace(placeId, needFormat((format as Format | undefined) ?? deps.format), lang);
      return { result: placeForModel(d), cards: [cards.placeCard(newId(), d)] };
    }
    case "compare": {
      const { ids, format } = inputs.compare.parse(rawInput);
      return { result: await data.compare(ids, needFormat((format as Format | undefined) ?? deps.format), lang), cards: [] };
    }
    case "offer_measurement": {
      const { placeId } = inputs.offer_measurement.parse(rawInput);
      const r = await data.getMeasureOptions(placeId, lang);
      return { result: r, cards: [cards.measureOfferCard(newId(), placeId, r)] };
    }
    case "order_measurement": {
      const req = inputs.order_measurement.parse(rawInput);
      const problem = orderProblem(req.days, req.startDate, deps.today ?? new Date());
      // Второй заказ того же места вместо переноса даты — нет: перенос в чате не поддерживается (QA 20.12, M7).
      const list = await data.listMeasurements(sessionId).catch(() => ({ items: [] }));
      const pending = list.items.find((m) => m.placeId === req.placeId && m.status === "scheduled" && (m.day !== req.startDate || m.days !== req.days));
      if (pending) throw new Error(t(lang, "rescheduleNo", { date: pending.day }));
      if (problem === "minDays") throw new Error(t(lang, "orderMinDays", { min: MIN_DAYS }));
      if (problem === "badDate") throw new Error(t(lang, "orderBadDate"));
      const place = await data.getPlace(req.placeId, deps.format, lang);
      const o = await orderOnce(data, sessionId, req);
      return {
        result: { measurementId: o.measurementId, status: o.status, alreadyOrdered: o.duplicate, placeTitle: place.title, days: req.days, startDate: req.startDate },
        cards: [simulateCard(newId(), lang, o.measurementId)],
        order: { ...req, measurementId: o.measurementId, title: place.title, duplicate: o.duplicate },
      };
    }
    case "get_measurement": {
      const { measurementId } = inputs.get_measurement.parse(rawInput);
      // Только свой замер (или демо): чужой id → not_found (QA API 20.12).
      const m = await data.getMeasurement(measurementId, lang, sessionId);
      const result = { ...m, hourly: { note: "keys are local hours 07:00..23:00; value = people per hour", weekday: labelHours(m.hourly.weekday), weekend: labelHours(m.hourly.weekend) } };
      return { result, cards: [cards.measureResultCard(newId(), m)] };
    }
    case "start_passport": {
      const req = inputs.start_passport.parse(rawInput);
      const started = await data.startPassport(sessionId, req);
      const detail = await data.getPassport(started.passportId, lang);
      return { result: { ...started, passport: detail }, cards: [cards.passportCard(newId(), detail)] };
    }
    default:
      throw new Error(`unknown tool ${name}`);
  }
}
