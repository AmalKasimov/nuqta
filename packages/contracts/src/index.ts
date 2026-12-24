// Контракты API бэкенд → фронт. Источник правды — docs/08-api-contracts.md.
// Меняет только оркестратор, с записью в kb/product.md «Решения».
import { z } from "zod";

// ---------- Общее ----------
export const Lang = z.enum(["ru", "uz", "en"]);
export type Lang = z.infer<typeof Lang>;

export const SourceRef = z.object({ id: z.string().min(1), name: z.string().min(1), asOf: z.string().min(1) });
export type SourceRef = z.infer<typeof SourceRef>;

/** Метка факта для карточки (docs/09): «много конкурентов», «выше среднего по району». tone — цвет метки. */
export const FactTag = z.object({ text: z.string().min(1), tone: z.enum(["good", "bad", "neutral"]) });
export type FactTag = z.infer<typeof FactTag>;

export const Fact = z.object({
  label: z.string().min(1),
  value: z.union([z.number(), z.string()]),
  unit: z.string().optional(),
  approx: z.boolean().optional(),
  tag: FactTag.optional(),
  source: SourceRef,
});
export type Fact = z.infer<typeof Fact>;

export const ApiError = z.object({ error: z.object({ code: z.string().min(1), message: z.string() }) });
export type ApiError = z.infer<typeof ApiError>;

export const Format = z.enum(["coffee", "lavash", "pharmacy", "minimarket"]);
export type Format = z.infer<typeof Format>;

const Lat = z.number().min(-90).max(90);
const Lon = z.number().min(-180).max(180);
const Score = z.number().min(0).max(100);
const Share = z.number().min(0).max(1);

// ---------- Карточки чата (§1) ----------
export const ParsedFieldKey = z.enum(["format", "districts", "budget_usd", "rent_max_usd", "hours", "seating"]);
export const ParsedField = z.object({
  key: ParsedFieldKey,
  value: z.union([z.string(), z.number(), z.array(z.string())]),
  origin: z.enum(["from_text", "suggested"]),
  confirmed: z.boolean(),
});
export type ParsedField = z.infer<typeof ParsedField>;

export const Question = z.object({
  key: z.string().min(1),
  text: z.string().min(1),
  options: z.array(z.object({ label: z.string(), value: z.string() })),
});
export type Question = z.infer<typeof Question>;

export const MiniMap = z.object({
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  pins: z.array(z.object({ placeId: z.string(), n: z.number().int().positive(), lat: Lat, lon: Lon })),
  cells: z.array(z.object({ id: z.string(), score: Score })).optional(),
});
export type MiniMap = z.infer<typeof MiniMap>;

export const PlaceTeaser = z.object({
  placeId: z.string().min(1),
  n: z.number().int().positive(),
  title: z.string().min(1),
  score: Score,
  reason: z.string().min(1),
  /** Вторая строка адреса: «р-н Чиланзар, Ташкент». */
  areaLine: z.string().min(1).optional(),
  lat: Lat,
  lon: Lon,
});
export type PlaceTeaser = z.infer<typeof PlaceTeaser>;

export const CardActionKind = z.enum([
  "open_place", "compare", "open_map", "offer_measure", "order_measure",
  "open_measurement", "share_passport", "edit_field", "answer",
  /** Демо: «перемотать» заказанный замер до готового (синтетика, demo: true). payload: { measurementId } */
  "simulate_measure",
  /** Интервью (docs/09): «Хватит, покажи» — перейти к анализу с тем, что собрано. */
  "show_results",
]);
export const CardAction = z.object({ kind: CardActionKind, payload: z.record(z.string(), z.unknown()) });
export type CardAction = z.infer<typeof CardAction>;

export const PlaceSummary = z.object({
  placeId: z.string().min(1),
  title: z.string().min(1),
  score: Score,
  verdict: z.string().min(1),
  facts: z.array(Fact).min(3).max(4),
  actions: z.array(CardAction),
});
export type PlaceSummary = z.infer<typeof PlaceSummary>;

export const MeasureDays = z.union([z.literal(1), z.literal(3), z.literal(7), z.literal(30)]);
export type MeasureDays = z.infer<typeof MeasureDays>;
/** price — Fact в USD (тариф Nuqta, решение 20.12): $69 / $99 / $158 / $429 за 1 / 3 / 7 / 30 дней, установка $39 включена. */
export const MeasureOption = z.object({
  days: MeasureDays, label: z.string().min(1), gives: z.string().min(1), price: Fact,
  /** amal-patch-02 (за флагом SALES_BOT): id тарифа, цена в сумах, «Рекомендуем ★». */
  id: z.string().optional(), priceUzs: z.number().int().positive().optional(), recommended: z.boolean().optional(),
});
export type MeasureOption = z.infer<typeof MeasureOption>;

export const MeasureSummary = z.object({
  passersWeekday: Fact,
  passersWeekend: Fact.optional(),
  peak: Fact,
  foodClusterShare: Fact,
  sparkline: z.array(z.number()), // часы 7..23
  demo: z.boolean(),
});
export type MeasureSummary = z.infer<typeof MeasureSummary>;

export const PassportSummary = z.object({
  passportId: z.string().min(1),
  title: z.string().min(1),
  areaM2: z.number().positive(),
  freeFrom: z.string().min(1),
  facts: z.array(Fact),
  shareUrl: z.string().min(1),
});
export type PassportSummary = z.infer<typeof PassportSummary>;

// ---------- Интервью (docs/09-chat-interview.md) ----------
export const SlotKey = z.enum(["format", "area", "address", "rentBudget", "sqm", "hours", "areaM2", "freeFrom"]);
export type SlotKey = z.infer<typeof SlotKey>;
/** Слоты хранит фронт и шлёт обратно с каждым запросом; сервер без состояния. */
/** Профиль бизнеса (amal-patch-02, docs/11 §2): собирается после результата, за флагом SALES_BOT. */
export const BusinessProfileSlots = z.object({
  concept: z.string().min(1).optional(),
  avgCheck: z.string().min(1).optional(),
  audience: z.string().min(1).optional(),
  peak: z.string().min(1).optional(),
  stage: z.string().min(1).optional(),
  competitorsFear: z.string().min(1).optional(),
  openBy: z.string().min(1).optional(),
  capexUsd: z.number().positive().optional(),
});
export type BusinessProfileSlots = z.infer<typeof BusinessProfileSlots>;

export const Slots = z.object({
  /** pick — «подобрать место»; address — «мой адрес»; landlord — паспорт точки для арендодателя. */
  mode: z.enum(["pick", "address", "landlord"]).optional(),
  /** other — формат, который мы пока не скорим (салон красоты и т. п.). */
  format: z.union([Format, z.literal("other")]).optional(),
  /** Районы (канонические имена) или "any" — «не знаю, подберите». */
  area: z.union([z.array(z.string().min(1)).min(1), z.literal("any")]).optional(),
  address: z.string().min(1).optional(),
  /** Координаты адреса — только из геокодера, не выдумываются. */
  point: z.object({ lat: Lat, lon: Lon }).optional(),
  rentBudget: z.object({ minUsd: z.number().nonnegative().optional(), maxUsd: z.number().positive().optional() }).optional(),
  sqm: z.object({ min: z.number().nonnegative().optional(), max: z.number().positive().optional() }).optional(),
  hours: z.enum(["morning", "day", "evening", "24h"]).optional(),
  /** Арендодатель: площадь помещения и дата, с которой свободно. */
  areaM2: z.number().positive().optional(),
  freeFrom: z.string().optional(),
  profile: BusinessProfileSlots.optional(),
});
export type Slots = z.infer<typeof Slots>;
export const QuestionOption = z.object({ label: z.string().min(1), value: z.string().min(1), icon: z.string().optional() });
export type QuestionOption = z.infer<typeof QuestionOption>;
export const ChatSlotsEvent = z.object({
  slots: Slots, filled: z.number().int().nonnegative(), total: z.number().int().positive(), phase: z.enum(["collect", "analyze"]),
});
export type ChatSlotsEvent = z.infer<typeof ChatSlotsEvent>;

/** Карточка профиля бизнеса (docs/11 §4). assumed — бот вывел сам, человек не отвечал. */
export const BusinessProfile = z.object({
  title: z.string().min(1),
  facts: z.array(z.object({ key: z.string().min(1), label: z.string().min(1), value: z.string().min(1), assumed: z.boolean().optional() })),
  audienceHint: z.string().min(1),
  whatCameraChecks: z.array(z.string().min(1)).max(3),
  actions: z.array(CardAction),
});
export type BusinessProfile = z.infer<typeof BusinessProfile>;

export const Card = z.discriminatedUnion("type", [
  z.object({ type: z.literal("parsed"), id: z.string(), fields: z.array(ParsedField), missing: z.array(Question) }),
  z.object({ type: z.literal("shortlist"), id: z.string(), requestId: z.string(), format: Format, map: MiniMap, places: z.array(PlaceTeaser) }),
  z.object({ type: z.literal("place"), id: z.string(), place: PlaceSummary }),
  z.object({ type: z.literal("measure_offer"), id: z.string(), placeId: z.string(), options: z.array(MeasureOption), pitch: z.array(z.string().min(1)).max(3).optional(), measurementId: z.string().optional() }),
  z.object({ type: z.literal("measure_result"), id: z.string(), measurementId: z.string(), summary: MeasureSummary }),
  z.object({ type: z.literal("passport"), id: z.string(), passport: PassportSummary }),
  z.object({ type: z.literal("business_profile"), id: z.string(), profile: BusinessProfile }),
  z.object({ type: z.literal("question"), id: z.string(), slot: z.string().min(1), text: z.string().min(1), options: z.array(QuestionOption), allowFree: z.boolean() }),
]);
export type Card = z.infer<typeof Card>;

// ---------- Чат места (docs/09 «Чат места») ----------
/** Отдельный диалог на адрес/замер: сервер помнит контекст треда, фронт шлёт threadId (и context при первом сообщении). */
/** format — формат, под который смотрели место (из шорт-листа/шторки); без него — оценка по кофейне. */
export const ChatContext = z.object({ placeId: z.string().min(1), measurementId: z.string().min(1).optional(), format: Format.optional() });
export type ChatContext = z.infer<typeof ChatContext>;
export const ChatThread = z.object({
  threadId: z.string().min(1), placeId: z.string().min(1), measurementId: z.string().optional(), format: Format.optional(), title: z.string(),
  createdAt: z.string(), updatedAt: z.string(),
});
export type ChatThread = z.infer<typeof ChatThread>;
export const ChatThreadsResponse = z.object({ threads: z.array(ChatThread) });
export type ChatThreadsResponse = z.infer<typeof ChatThreadsResponse>;

// ---------- GET /api/geocode?q= (подсказки адреса, S2) ----------
export const GeocodeHit = z.object({ label: z.string().min(1), district: z.string().optional(), lat: Lat, lon: Lon });
export type GeocodeHit = z.infer<typeof GeocodeHit>;
export const GeocodeResponse = z.object({ results: z.array(GeocodeHit).max(3) });
export type GeocodeResponse = z.infer<typeof GeocodeResponse>;

/** POST /api/photo — фото помещения или улицы, разбор словами (без цифр). image — base64 без префикса data:, до ~4 МБ. */
export const PhotoRequest = z.object({
  image: z.string().min(100).max(5_600_000),
  mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  point: z.object({ lat: Lat, lon: Lon }).optional(),
  format: Format.optional(),
  lang: Lang.optional(),
});
export type PhotoRequest = z.infer<typeof PhotoRequest>;
export const PhotoResponse = z.object({ text: z.string().min(1) });
export type PhotoResponse = z.infer<typeof PhotoResponse>;

// ---------- POST /api/chat (SSE) ----------
/** Длина сообщения в чат: длиннее — 400 `too_long` (защита бюджета модели). */
export const CHAT_MESSAGE_MAX = 1000;
export const ChatRequest = z
  .object({
    sessionId: z.string().min(1).max(100), message: z.string().max(CHAT_MESSAGE_MAX), lang: Lang.optional(), action: CardAction.optional(),
    slots: Slots.optional(),
    /** «Глубокий отчёт»: анализ на claude-opus-5-5 вместо claude-sonnet-5-5. */
    deep: z.boolean().optional(),
    /** Чат места: id треда (фронт генерирует, uuid). Нет — главный чат-интервью сессии. */
    threadId: z.string().min(1).max(100).optional(),
    /** Контекст треда; обязателен при первом сообщении нового треда, дальше сервер берёт сохранённый. */
    context: ChatContext.optional(),
  })
  .refine((r) => r.message.trim().length > 0 || r.action !== undefined, { message: "message or action required" });
export type ChatRequest = z.infer<typeof ChatRequest>;

export const ChatTextEvent = z.object({ delta: z.string() });
export const ChatCardEvent = z.object({ card: Card });
export const ChatDoneEvent = z.object({ messageId: z.string().min(1), scripted: z.boolean().optional() });
export const ChatErrorEvent = z.object({ code: z.string().min(1), message: z.string() });
export const ChatEventSchemas = { text: ChatTextEvent, card: ChatCardEvent, slots: ChatSlotsEvent, done: ChatDoneEvent, error: ChatErrorEvent } as const;
export type ChatEventName = keyof typeof ChatEventSchemas;

export const ChatHistoryResponse = z.object({
  messages: z.array(z.object({
    id: z.string(), role: z.enum(["user", "bot"]), text: z.string(), cards: z.array(Card), createdAt: z.string(),
  })),
});
export type ChatHistoryResponse = z.infer<typeof ChatHistoryResponse>;

// ---------- §2 инструменты = REST ----------
export const ParseRequestBody = z.object({ text: z.string().min(1) });
export const ParseRequestResponse = z.object({ fields: z.array(ParsedField), missing: z.array(Question) });
export type ParseRequestResponse = z.infer<typeof ParseRequestResponse>;

export const ShortlistRequest = z.object({
  format: Format,
  districts: z.array(z.string()).optional(),
  rentMaxUsd: z.number().positive().optional(),
  /** Площадь помещения, м²: бюджет rentMaxUsd сравнивается со ставкой $/м² рядом × площадь (аудит 20.12, п. 9). Нет — площадь по умолчанию для формата. */
  areaM2: z.number().positive().optional(),
  near: z.object({ lat: Lat, lon: Lon, radiusM: z.number().positive() }).optional(),
});
export type ShortlistRequest = z.infer<typeof ShortlistRequest>;

export const ShortlistResponse = z.object({
  requestId: z.string().min(1),
  shortlistId: z.string().min(1),
  places: z.array(PlaceTeaser).min(3).max(4),
  map: MiniMap,
  relaxed: z.object({ rentMaxUsd: z.number(), extraPlaces: z.number().int() }).optional(),
});
export type ShortlistResponse = z.infer<typeof ShortlistResponse>;

export const ComponentKey = z.enum(["resident", "daytime", "pyatak", "wealth", "momentum", "competition"]);
export type ComponentKey = z.infer<typeof ComponentKey>;
/** demand — «кто рядом приносит клиентов» (якоря спроса под формат). */
export const SectionKey = z.enum(["people", "nearby", "demand", "money", "district", "rent", "sources"]);

export const PlaceDetail = z.object({
  placeId: z.string().min(1),
  title: z.string().min(1),
  address: z.string(),
  district: z.string().min(1),
  /** Вторая строка адреса на языке запроса: «р-н Чиланзар, Ташкент». */
  areaLine: z.string().min(1),
  lat: Lat,
  lon: Lon,
  /** Место из подбора = квадрат сетки, а не конкретная дверь: радиус зоны поиска вокруг точки (м). У адреса/закреплённого места нет. */
  searchZoneM: z.number().positive().optional(),
  cellId: z.string().min(1),
  score: Score,
  verdict: z.string().min(1),
  components: z.array(z.object({ key: ComponentKey, label: z.string().min(1), value: Score, source: SourceRef })),
  sections: z.array(z.object({
    key: SectionKey,
    title: z.string().min(1),
    facts: z.array(Fact),
    list: z.array(z.object({ name: z.string(), distanceM: z.number().nonnegative(), category: z.string(), url: z.string().url().optional() })).optional(),
  })),
  formats: z.array(z.object({ format: Format, score: Score })),
  measurement: z.object({ measurementId: z.string(), status: z.string() }).optional(),
});
export type PlaceDetail = z.infer<typeof PlaceDetail>;

export const CompareResponse = z.object({
  rows: z.array(z.object({ key: z.string(), label: z.string(), values: z.array(Fact.nullable()) })),
  bestIndex: z.number().int().nonnegative(),
});
export type CompareResponse = z.infer<typeof CompareResponse>;

/** GET /api/rent/compare (docs/12 §4, за флагом SALES_BOT). Ставки $/м²/мес по объявлениям OLX, не сделки. */
export const RentCompareResponse = z.object({
  /** Медиана района (n ≥ 15) или города (base: "city"). */
  districtMedianUsdM2: z.number().nonnegative(),
  base: z.enum(["district", "city"]),
  nDistrict: z.number().int().nonnegative(),
  /** null — в 1 км меньше 5 объявлений. */
  nearMedianUsdM2: z.number().nonnegative().nullable(),
  nNear: z.number().int().nonnegative(),
  /** Ставка из priceUsd/areaM2, если переданы. */
  offeredUsdM2: z.number().nonnegative().optional(),
  /** Предложенная ставка к медиане рядом (или района), иначе медиана рядом к медиане района; null — сравнивать не с чем. */
  deltaPct: z.number().int().nullable(),
  tone: FactTag.shape.tone.nullable(),
  snapshotDate: z.string().min(1),
});
export type RentCompareResponse = z.infer<typeof RentCompareResponse>;

export const MeasureOptionsResponse = z.object({ options: z.array(MeasureOption) });
export type MeasureOptionsResponse = z.infer<typeof MeasureOptionsResponse>;

export const OrderMeasurementRequest = z.object({
  placeId: z.string().min(1),
  days: MeasureDays,
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type OrderMeasurementRequest = z.infer<typeof OrderMeasurementRequest>;
export const OrderMeasurementResponse = z.object({ measurementId: z.string().min(1), status: z.literal("scheduled") });
export type OrderMeasurementResponse = z.infer<typeof OrderMeasurementResponse>;

export const AgeBand = z.enum(["15-24", "25-44", "45-64", "65+"]);
export const MeasurementStatus = z.enum(["scheduled", "running", "done", "offline"]);
export type MeasurementStatus = z.infer<typeof MeasurementStatus>;

export const MeasurementDetail = z.object({
  measurementId: z.string().min(1),
  placeTitle: z.string().min(1),
  /** Место замера (id для GET /api/places/:id и чата места). */
  placeId: z.string().min(1).optional(),
  /** Вывод одной фразой из данных замера (пик и разница будни/выходные); нет данных — нет поля. */
  verdict: z.string().min(1).optional(),
  /** Что значит индекс дохода по машинам, одной фразой. */
  incomeText: z.string().min(1).optional(),
  days: z.number().int().positive(),
  from: z.string(),
  to: z.string(),
  status: z.string(),
  demo: z.boolean(),
  calibration: z.object({ manualCount: z.number(), cameraCount: z.number(), errorPct: z.number() }).nullable(),
  hourly: z.object({ weekday: z.array(z.number().nullable()), weekend: z.array(z.number().nullable()) }), // индекс 0 = 07:00
  kpis: z.array(Fact),
  cars: z.array(z.object({ model: z.string(), share: Share })),
  incomeIndex: Fact,
  audience: z.array(z.object({ ageBand: AgeBand, share: Share })),
  womenShare: Share.nullable(),
  zones: z.array(z.object({ id: z.string(), label: z.string(), kind: z.enum(["line", "zone"]) })),
  quality: z.object({ hoursNoData: z.number().nonnegative(), cameraOkPct: z.number().min(0).max(100) }),
  /** Связь с камерой: конец последнего принятого окна и сколько окон пришло. Нет поля — камера ещё ничего не прислала. */
  camera: z.object({ lastWindowAt: z.string(), windows: z.number().int().positive() }).optional(),
});
export type MeasurementDetail = z.infer<typeof MeasurementDetail>;

// ---------- Камера → сервис (docs/08 §Камера) ----------
const Count = z.number().int().min(0).max(100_000);
/** Окно 15 минут с камеры: только счётчики, без кадров, лиц и номеров (docs/07 §B). */
export const CameraWindow = z.object({
  /** Начало окна, UTC, кратно 15 минутам: «2026-12-23T04:15:00Z». */
  ts: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:(?:00|15|30|45):00Z$/).refine((v) => !Number.isNaN(Date.parse(v))),
  /** Ракурс и кадры в порядке. */
  cameraOk: z.boolean(),
  /** Какую часть 15 минут камера реально смотрела. Меньше 70 % — окно не идёт в расчёт. */
  coveredPct: z.number().min(0).max(100),
  framesPct: z.number().min(0).max(100),
  fps: z.number().min(0).max(1000),
  counts: z.array(z.object({
    id: z.string().min(1).max(64), class: z.enum(["person", "car", "bus", "moto", "truck", "bike"]), direction: z.string().min(1).max(16), count: Count,
    dwellP50: z.number().min(0).nullable(), dwellP90: z.number().min(0).nullable(),
  })).max(200),
  people: z.array(z.object({ ageBand: z.enum([...AgeBand.options, "unknown"]), gender: z.enum(["m", "f", "unknown"]), count: Count })).max(15),
  cars: z.array(z.object({ model: z.string().min(1).max(40), state: z.enum(["parked", "passing"]), count: Count })).max(200),
});
export type CameraWindow = z.infer<typeof CameraWindow>;
export const CameraUpload = z.object({ cameraId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/), demo: z.boolean(), windows: z.array(CameraWindow).min(1).max(96) });
export type CameraUpload = z.infer<typeof CameraUpload>;
/** skipped — окна вне дат замера или из будущего: повторно слать не нужно. */
export const CameraUploadResponse = z.object({ accepted: z.number().int(), skipped: z.number().int(), status: MeasurementStatus });
export type CameraUploadResponse = z.infer<typeof CameraUploadResponse>;
export const CameraTokenResponse = z.object({ measurementId: z.string(), token: z.string().min(1) });
export type CameraTokenResponse = z.infer<typeof CameraTokenResponse>;

/** Управляющие символы и bidi-override (U+202A–202E, U+2066–2069, LRM/RLM/ALM) — подмена текста адреса в паспорте и ссылке. */
const CONTROL_RE = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/** Текст от человека: без управляющих и bidi-символов, обрезан по краям, длина в пределах. */
const cleanText = (max: number) => z.string().transform((v) => v.replace(CONTROL_RE, "").trim()).pipe(z.string().min(1).max(max));
export const PASSPORT_ADDRESS_MAX = 200;
export const PASSPORT_AREA_MAX_M2 = 10_000;
export const PASSPORT_FREE_FROM_MAX = 40;

export const StartPassportRequest = z.object({
  /** Границы 20.12 (аудит M6): адрес ≤ 200, площадь 1..10 000 м², «свободно с» — дата YYYY-MM-DD или текст ≤ 40. */
  address: cleanText(PASSPORT_ADDRESS_MAX),
  areaM2: z.number().finite().min(1).max(PASSPORT_AREA_MAX_M2),
  freeFrom: cleanText(PASSPORT_FREE_FROM_MAX),
  /** Точка адреса (геокодер). Без неё в паспорте только данные арендодателя, без фактов вокруг и скоров. */
  lat: Lat.optional(), lon: Lon.optional(),
});
export type StartPassportRequest = z.infer<typeof StartPassportRequest>;
export const StartPassportResponse = z.object({ passportId: z.string().min(1), placeId: z.string().min(1), shareToken: z.string().min(1) });
export type StartPassportResponse = z.infer<typeof StartPassportResponse>;

export const PassportDetail = PassportSummary.extend({
  /** Место паспорта (для карты и чата места). */
  placeId: z.string().min(1).optional(),
  /** Вторая строка адреса: «р-н Чиланзар, Ташкент» (есть, если у паспорта есть точка). */
  areaLine: z.string().min(1).optional(),
  formats: z.array(z.object({ format: Format, score: Score })),
  requests: z.array(z.object({ id: z.string(), format: Format, date: z.string(), status: z.enum(["new", "in_progress", "closed"]) })),
  measurement: MeasurementDetail.optional(),
});
export type PassportDetail = z.infer<typeof PassportDetail>;
/** GET /api/p/:token — публичная версия, без запросов арендаторов. */
/** Публичная версия по токену: без запросов арендаторов и без passportId (id открывает приватный паспорт; изменено 20.12, аудит п. 2). */
export const PublicPassport = PassportDetail.omit({ requests: true, passportId: true });
export type PublicPassport = z.infer<typeof PublicPassport>;

// ---------- Вторичные экраны ----------
export const PlacesListResponse = z.array(PlaceTeaser);
export const MeasurementsListResponse = z.object({
  items: z.array(z.object({
    measurementId: z.string(), placeTitle: z.string(), placeId: z.string().optional(), day: z.string(), days: z.number().int().positive(), status: MeasurementStatus,
  })),
});
export type MeasurementsListResponse = z.infer<typeof MeasurementsListResponse>;

const Geometry = z.object({ type: z.enum(["Polygon", "MultiPolygon"]), coordinates: z.array(z.unknown()) });
export const GridFeatureCollection = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(z.object({
    type: z.literal("Feature"), geometry: Geometry,
    properties: z.object({ id: z.string(), score: Score, district: z.string() }),
  })),
});
export const DistrictsFeatureCollection = z.object({
  type: z.literal("FeatureCollection"),
  features: z.array(z.object({
    type: z.literal("Feature"), geometry: Geometry,
    properties: z.object({ district: z.string(), population: z.number(), tradeGrowthPct: z.number(), bestScore: Score }),
  })),
});
