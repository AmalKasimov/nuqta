// Инструменты Claude = функции docs/08 §2 поверх DataSource. Возвращают JSON для Claude и карточки для клиента.
import type { Card, Format, Lang } from "@nuqta/contracts";
import { ShortlistRequest, Format as FormatSchema, MeasureDays } from "@nuqta/contracts";
import { z } from "zod";
import type { DataSource } from "@/lib/data";
import * as cards from "./cards";
import { parseRequest, type Geocoder } from "./parse";
export { TOOL_DEFS } from "./prompts/tool-defs";

export type ToolDeps = { data: DataSource; sessionId: string; lang: Lang; newId: () => string; geocode?: Geocoder; verdict?: (d: import("@nuqta/contracts").PlaceDetail) => Promise<string | undefined> };
export type ToolOutput = { result: unknown; cards: Card[] };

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
      const d = await data.getPlace(placeId, format as Format | undefined, lang);
      const verdict = await deps.verdict?.(d);
      return { result: d, cards: [cards.placeCard(newId(), d, verdict)] };
    }
    case "compare": {
      const { ids, format } = inputs.compare.parse(rawInput);
      return { result: await data.compare(ids, format, lang), cards: [] };
    }
    case "offer_measurement": {
      const { placeId } = inputs.offer_measurement.parse(rawInput);
      const r = await data.getMeasureOptions(placeId, lang);
      return { result: r, cards: [cards.measureOfferCard(newId(), placeId, r)] };
    }
    case "order_measurement": {
      const req = inputs.order_measurement.parse(rawInput);
      return { result: await data.orderMeasurement(sessionId, req), cards: [] };
    }
    case "get_measurement": {
      const { measurementId } = inputs.get_measurement.parse(rawInput);
      const m = await data.getMeasurement(measurementId, lang);
      return { result: m, cards: [cards.measureResultCard(newId(), m)] };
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
