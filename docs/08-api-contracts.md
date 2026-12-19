# Контракты API (бэкенд → фронт)

Фронт придёт вторым архивом и будет ходить только сюда. Поэтому формы ответов фиксируются здесь и в `packages/contracts` (zod-схемы + TS-типы). Изменение контракта — только через оркестратора и с записью в kb/product.md «Решения».

Механика продукта v7: **чат → «Понял так» → шорт-лист → карточка адреса → предложение замера → результат замера**, плюс вторичные экраны (адрес подробно, сравнение, карта, замер подробно, места, замеры, паспорт, публичный паспорт).

Общее:
- База: `/api/*` в `apps/web` (Next.js route handlers, Node runtime). Ответы JSON, ошибки `{ error: { code, message } }` + HTTP-код.
- Без авторизации: заголовок `x-session-id` (uuid, фронт генерирует и хранит). Демо-org — `DEMO_ORG_ID`.
- Каждое число, которое видит пользователь, приходит с источником: `Fact = { label: string; value: number | string; unit?: string; approx?: boolean; source: SourceRef }`, `SourceRef = { id: string; name: string; asOf: string }` (например `{ id: "siat-246", name: "SIAT", asOf: "2026" }`).
- Языки: `?lang=ru|uz` (по умолчанию ru, uz — латиница) у всех GET-роутов и `lang` в теле POST. Тексты фактов, reason, verdict и заголовки секций бэкенд отдаёт уже на нужном языке.
- `DATA_SOURCE=fixtures|supabase`: обе реализации отдают одинаковые формы. Контрактный тест (`pnpm test contracts`) гоняет все роуты в обоих режимах.

## 1. Чат — главный роут

`POST /api/chat` — стрим (SSE, `text/event-stream`).
Запрос: `{ sessionId: string, message: string, lang?: "ru" | "uz", action?: CardAction }`. `action` приходит, когда человек нажал кнопку в карточке (тогда `message` может быть пустым).
События:
- `event: text` — `{ delta: string }` (короткий ответ бота, 1–2 предложения)
- `event: card` — `{ card: Card }`
- `event: done` — `{ messageId: string }`
- `event: error` — `{ code, message }`

```ts
type Card =
  | { type: "parsed"; id: string; fields: ParsedField[]; missing: Question[] }
  | { type: "shortlist"; id: string; requestId: string; format: Format; map: MiniMap; places: PlaceTeaser[] }
  | { type: "place"; id: string; place: PlaceSummary }
  | { type: "measure_offer"; id: string; placeId: string; options: MeasureOption[] }
  | { type: "measure_result"; id: string; measurementId: string; summary: MeasureSummary }
  | { type: "passport"; id: string; passport: PassportSummary }
  | { type: "question"; id: string; question: Question };

type ParsedField = { key: "format" | "districts" | "budget_usd" | "rent_max_usd" | "hours" | "seating"; value: string | number | string[]; origin: "from_text" | "suggested"; confirmed: boolean };
type Question = { key: string; text: string; options: { label: string; value: string }[] };
type Format = "coffee" | "lavash" | "pharmacy" | "minimarket";
type MiniMap = { bbox: [number, number, number, number]; pins: { placeId: string; n: number; lat: number; lon: number }[]; cells?: { id: string; score: number }[] };
type PlaceTeaser = { placeId: string; n: number; title: string; score: number; reason: string; lat: number; lon: number };
type PlaceSummary = { placeId: string; title: string; score: number; verdict: string; facts: Fact[] /* 3–4 */; actions: CardAction[] };
type MeasureOption = { days: 1 | 3 | 7 | 30; label: string; gives: string; price: Fact /* USD, тариф Nuqta: 49 / 129 / 249 / 690 */ };
type MeasureSummary = { passersWeekday: Fact; passersWeekend?: Fact; peak: Fact; foodClusterShare: Fact; sparkline: number[] /* 7..23 ч */; demo: boolean };
type PassportSummary = { passportId: string; title: string; areaM2: number; freeFrom: string; facts: Fact[]; shareUrl: string };
type CardAction = { kind: "open_place" | "compare" | "open_map" | "offer_measure" | "order_measure" | "open_measurement" | "share_passport" | "edit_field" | "answer" | "simulate_measure" /* демо: перемотать заказ до готового */; payload: Record<string, unknown> };
```

**Как устроен:** Claude (`claude-sonnet-5-5`) с tool use. Инструменты — функции бэкенда (раздел 2), Claude сам ничего не считает и каждую цифру берёт из результата инструмента. Карточки собирает бэкенд из результатов инструментов, а не Claude из текста: так цифры в карточке всегда совпадают с данными. Короткие строки (`reason`, `verdict`) — `claude-haiku-5-5` по переданным числам или шаблон.
**Демо-режим:** нет ключа, таймаут 15 с или сеть упала → `lib/chat/scripted.ts` отдаёт тот же сценарий из фикстур, в `done` флаг `scripted: true`.
**История:** `GET /api/chat/history?sessionId=` → `{ messages: { id, role: "user" | "bot", text, cards: Card[], createdAt }[] }`.

## 2. Инструменты Claude = REST-роуты (фронт тоже может звать их напрямую)

| Инструмент | Роут | Вход | Выход |
|---|---|---|---|
| `parse_request` | `POST /api/requests/parse` | `{ text }` | `{ fields: ParsedField[], missing: Question[] }` (геокодинг: Nominatim / Overture addresses; не найдено — вопрос, координаты не выдумывать) |
| `find_shortlist` | `POST /api/shortlists` | `{ format, districts?: string[], rentMaxUsd?, near?: {lat,lon,radiusM} }` | `{ requestId, shortlistId, places: PlaceTeaser[3–4], map: MiniMap, relaxed?: { rentMaxUsd: number; extraPlaces: number } }` |
| `get_place` | `GET /api/places/:id?format=` | — | `PlaceDetail` (ниже) |
| `compare` | `GET /api/compare?ids=a,b,c&format=` | — | `{ rows: { key, label, values: (Fact | null)[] }[], bestIndex }` |
| `offer_measurement` | `GET /api/places/:id/measure-options` | — | `{ options: MeasureOption[] }` |
| `order_measurement` | `POST /api/measurements` | `{ placeId, days, startDate }` | `{ measurementId, status: "scheduled" }` |
| `get_measurement` | `GET /api/measurements/:id` | — | `MeasurementDetail` (ниже) |
| `start_passport` | `POST /api/passports` | `{ address, areaM2, freeFrom }` | `{ passportId, placeId, shareToken }` |

Остальные роуты для вторичных экранов:
- `GET /api/map/grid?format=` → GeoJSON FeatureCollection ячеек 500 м: `properties: { id, score, district }` (упрощённая геометрия, ≤ 1,5 МБ, кэш).
- `GET /api/map/districts?format=` (необязательный, по умолчанию coffee) → GeoJSON районов + `{ population, tradeGrowthPct, bestScore }`.
- `POST /api/measurements/:id/simulate` (демо, только заказ своей сессии) → `MeasurementDetail` со статусом `done`, синтетика, `demo: true`.
- `GET /api/places?sessionId=` → сохранённые места `PlaceTeaser[]`.
- `GET /api/measurements?sessionId=` → `{ items: { measurementId, placeTitle, day, days, status: "scheduled" | "running" | "done" | "offline" }[] }`.
- `GET /api/passports/:id` → `PassportDetail`; `GET /api/p/:token` → публичная версия (без запросов арендаторов).

```ts
type PlaceDetail = {
  placeId: string; title: string; address: string; district: string; lat: number; lon: number; cellId: string;
  score: number; verdict: string;
  components: { key: "resident" | "daytime" | "pyatak" | "wealth" | "momentum" | "competition"; label: string; value: number; source: SourceRef }[];
  sections: { key: "people" | "nearby" | "money" | "district" | "rent" | "sources"; title: string; facts: Fact[]; list?: { name: string; distanceM: number; category: string }[] }[];
  formats: { format: Format; score: number }[];
  measurement?: { measurementId: string; status: string };
};
type MeasurementDetail = {
  measurementId: string; placeTitle: string; days: number; from: string; to: string; status: string; demo: boolean;
  calibration: { manualCount: number; cameraCount: number; errorPct: number } | null;
  hourly: { weekday: (number | null)[]; weekend: (number | null)[] } /* индекс 0 = 07:00, null = нет данных */;
  kpis: Fact[]; cars: { model: string; share: number }[]; incomeIndex: Fact;
  audience: { ageBand: "15-24" | "25-44" | "45-64" | "65+"; share: number }[]; womenShare: number | null;
  zones: { id: string; label: string; kind: "line" | "zone" }[];
  quality: { hoursNoData: number; cameraOkPct: number };
};
type PassportDetail = PassportSummary & { formats: { format: Format; score: number }[]; requests: { id: string; format: Format; date: string; status: "new" | "in_progress" | "closed" }[]; measurement?: MeasurementDetail };
```

## 3. Контрольные значения (тесты бэкенда)
- `POST /api/shortlists { format: "coffee", districts: ["Chilonzor"] }` → 4 лучших: C01395 / EVOS Chilanzar (72), C01331 (72), C01330 (71), C01529 (71) — веса «кофейня» из kb/product.md, конкуренция штрафует (в скор идёт 100 − перцентиль числа конкурентов). Порядок — по точному скору (72,45 > 71,70), при полном равенстве — по `daytime`; причина пишется в `reason`.
- `GET /api/places/<EVOS>` → жители 500 м в тысячах (≈9 600, `approx: true`), общепит в радиусе 500 м = 11, банкоматов 32, камер МВД 8.
- `GET /api/measurements/<демо>` → `demo: true`, сумма `hourly.weekday` ≈ 9 840.
