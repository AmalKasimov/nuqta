# Контракты API (бэкенд → фронт)

Фронт придёт вторым архивом и будет ходить только сюда. Поэтому формы ответов фиксируются здесь и в `packages/contracts` (zod-схемы + TS-типы). Изменение контракта — только через оркестратора и с записью в kb/product.md «Решения».

Механика продукта v7: **чат → «Понял так» → шорт-лист → карточка адреса → предложение замера → результат замера**, плюс вторичные экраны (адрес подробно, сравнение, карта, замер подробно, места, замеры, паспорт, публичный паспорт).

Общее:
- База: `/api/*` в `apps/web` (Next.js route handlers, Node runtime). Ответы JSON, ошибки `{ error: { code, message } }` + HTTP-код.
- Без авторизации: заголовок `x-session-id` (uuid, фронт генерирует и хранит). Демо-org — `DEMO_ORG_ID`.
- Каждое число, которое видит пользователь, приходит с источником: `Fact = { label: string; value: number | string; unit?: string; approx?: boolean; tag?: { text: string; tone: "good" | "bad" | "neutral" }; source: SourceRef }` (`tag` — метка факта по docs/09: «много конкурентов», «выше среднего по району»), `SourceRef = { id: string; name: string; asOf: string }` (например `{ id: "siat-246", name: "SIAT", asOf: "2026" }`).
- Языки: `?lang=ru|uz` (по умолчанию ru, uz — латиница) у всех GET-роутов и `lang` в теле POST. Тексты фактов, reason, verdict и заголовки секций бэкенд отдаёт уже на нужном языке.
- `DATA_SOURCE=fixtures|supabase`: обе реализации отдают одинаковые формы. Контрактный тест (`pnpm test contracts`) гоняет все роуты в обоих режимах.

## 1. Чат — главный роут

`POST /api/chat` — стрим (SSE, `text/event-stream`).
Лимиты: `message` до 1000 символов (длиннее → 400 `{ error: { code: "too_long", message } }`). Частота: 20 запросов за 10 минут на анонимную сессию — cookie `nuqta_sid` (HttpOnly, бэкенд ставит сам при первом запросе; фронту ничего делать не надо, кроме `credentials: "include"` при запросах с другого домена) и широкий потолок 300 за 10 минут на IP (на хакатоне все за одним NAT). Превышение → 429 `{ error: { code: "rate_limited", message } }` и `Retry-After` в секундах. Дневной бюджет токенов Claude на весь сервис (`CHAT_DAILY_TOKEN_BUDGET`, по умолчанию 3 000 000): исчерпан — чат отвечает правилами, без модели, формат ответа тот же. Тексты ошибок — на языке запроса.
Запрос: `{ sessionId: string, message: string, lang?: "ru" | "uz", action?: CardAction, slots?: Partial<Slots>, deep?: boolean }`. `action` приходит, когда человек нажал кнопку в карточке (тогда `message` может быть пустым). `slots` фронт хранит и шлёт обратно (docs/09: сервер без состояния интервью). `deep: true` — анализ на `claude-opus-5-5`.
События:
- `event: text` — `{ delta: string }` (короткий ответ бота, 1–2 предложения)
- `event: card` — `{ card: Card }`
- `event: slots` — `{ slots: Slots, filled: number, total: number, phase: "collect" | "analyze" }` после каждого хода, перед `done` — фронт рисует сегменты прогресса
- `event: done` — `{ messageId: string, scripted?: true }` (`scripted` — модель не ответила, ход собран правилами)
- `event: error` — `{ code, message }`

```ts
type Card =
  | { type: "parsed"; id: string; fields: ParsedField[]; missing: Question[] }
  | { type: "shortlist"; id: string; requestId: string; format: Format; map: MiniMap; places: PlaceTeaser[] }
  | { type: "place"; id: string; place: PlaceSummary }
  | { type: "measure_offer"; id: string; placeId: string; options: MeasureOption[] }
  | { type: "measure_result"; id: string; measurementId: string; summary: MeasureSummary }
  | { type: "passport"; id: string; passport: PassportSummary }
  | { type: "question"; id: string; slot: string; text: string; options: { label: string; value: string; icon?: string }[]; allowFree: boolean };

// docs/09: слоты интервью. mode: pick — подобрать место, address — проверить свой адрес, landlord — паспорт точки.
type Slots = {
  mode?: "pick" | "address" | "landlord"; format?: Format | "other"; area?: string[] | "any"; address?: string;
  point?: { lat: number; lon: number } /* только из геокодера */; rentBudget?: { minUsd?: number; maxUsd?: number };
  sqm?: { min?: number; max?: number }; hours?: "morning" | "day" | "evening" | "24h"; areaM2?: number; freeFrom?: string;
};

type ParsedField = { key: "format" | "districts" | "budget_usd" | "rent_max_usd" | "hours" | "seating"; value: string | number | string[]; origin: "from_text" | "suggested"; confirmed: boolean };
type Question = { key: string; text: string; options: { label: string; value: string }[] };
type Format = "coffee" | "lavash" | "pharmacy" | "minimarket";
type MiniMap = { bbox: [number, number, number, number]; pins: { placeId: string; n: number; lat: number; lon: number }[]; cells?: { id: string; score: number }[] };
type PlaceTeaser = { placeId: string; n: number; title: string; score: number; reason: string; lat: number; lon: number };
type PlaceSummary = { placeId: string; title: string; score: number; verdict: string; facts: Fact[] /* 3–4 */; actions: CardAction[] };
type MeasureOption = { days: 1 | 3 | 7 | 30; label: string; gives: string; price: Fact /* USD = сумы MEASURE_TARIFFS / курс ЦБ: 40 / 65 / 164; 1 день не продаём (изменено 20.12, аудит) */ };
type MeasureSummary = { passersWeekday: Fact; passersWeekend?: Fact; peak: Fact; foodClusterShare: Fact; sparkline: number[] /* 7..23 ч */; demo: boolean };
type PassportSummary = { passportId: string; title: string; areaM2: number; freeFrom: string; facts: Fact[]; shareUrl: string };
type CardAction = { kind: "open_place" | "compare" | "open_map" | "offer_measure" | "order_measure" | "open_measurement" | "share_passport" | "edit_field" | "answer" | "simulate_measure" /* демо: перемотать заказ до готового */ | "show_results" /* «Хватит, покажи» */; payload: Record<string, unknown> };
```

**Кнопки (payload):** `answer {slot, value}` — ответ чипсой на `question` (value из `options`); `show_results {}`; `open_place {placeId}`; `offer_measure {placeId}`; `order_measure {placeId, days, startDate?}` — без даты бэкенд отвечает вопросом `slot: "startDate"` (чипсы «Завтра / Послезавтра / С понедельника»); после заказа — вопрос `slot: "simulate"` с кнопкой «Перемотать до результата (демо)», её `answer` отдаёт `measure_result`; `simulate_measure {measurementId}`; `open_measurement {measurementId}`; `compare {}` (по последнему шорт-листу); `share_passport {}`; `edit_field {key}`.

**Как устроен (docs/09):** фаза 1 — сбор слотов: правила + `claude-haiku-5-5` (инструмент `set_slots`; числа и адрес обязаны быть в тексте сообщения), по одному вопросу за ход, не больше 4 вопросов до результата. Фаза 2 — анализ: карточки собирает бэкенд из DataSource (шорт-лист, карточка адреса, паспорт), текст 1–2 предложения пишет `claude-haiku-5-5` (`deep` → `claude-opus-5-5`) только по числам результата; свободный вопрос после результата — `claude-sonnet-5-5` с tool use (раздел 2). Вывод карточки места одной строкой (`verdict`) — Haiku по числам или шаблон («Сильное место для кофейни», «Кофейня рискованно: N конкурентов рядом»).
**Без модели:** нет ключа, таймаут или сеть упала → тот же поток правилами (`lib/chat/flow.ts`) на живых данных, события те же, в `done` флаг `scripted: true`.
**Добавлено 20.12 для экранов (поля необязательные, старые клиенты не ломаются):** `MeasurementDetail.placeId` (место замера), `verdict` (фраза из данных: пик и разница будни/выходные), `incomeText` (что значит индекс дохода: < 0,95 эконом, > 1,1 дороже среднего); `MeasurementsListResponse.items[].placeId`; `PlaceDetail.areaLine` и `PlaceTeaser.areaLine` — вторая строка адреса на языке запроса («р-н Чиланзар, Ташкент»); то же `PassportDetail.areaLine` и `PassportDetail.placeId`.

**Добавлено 20.12 (ночь, оркестратор; поля необязательные):** `ChatContext.format` и `ChatThread.format` — формат, под который смотрели место (сайдбар показывает, карточка треда считает по нему; колонка `chat_threads.format`, миграция 15); `PlaceDetail.searchZoneM` — у мест из подбора (квадрат сетки, а не дверь) радиус зоны поиска 250 м, у адреса и закреплённых мест поля нет; `SectionKey` += `demand` — «Кто приносит клиентов»: якоря спроса под формат в 1 км со списком ближайших.

**История:** `GET /api/chat/history?sessionId=[&threadId=]` → `{ messages: { id, role: "user" | "bot", text, cards: Card[], createdAt }[] }` (без `threadId` — главный чат-интервью; тред ещё без сообщений → пусто; чужой тред → 404).

**Чат места (docs/09):** тот же `POST /api/chat` с `threadId` (uuid, генерирует фронт) и `context: { placeId, measurementId? }` в первом сообщении треда; дальше сервер берёт контекст из `chat_threads`. Интервью нет, фаза сразу `analyze`: Sonnet с инструментами (`get_place`, `get_measurement`), без модели — правила: вопрос про поток/выходные/пик при замере → `measure_result`, иначе карточка места. Чужой или неизвестный тред без `context` → `event: error { code: "thread_not_found" }`.
- `GET /api/chat/threads?sessionId=` → `{ threads: { threadId, placeId, measurementId?, title, createdAt, updatedAt }[] }` — свежие сверху, для сайдбара (S7).
- `GET /api/geocode?q=` → `{ results: { label, district?, lat, lon }[] }` (≤ 3, Nominatim в рамке Ташкента, кэш на сервере). `q` короче 3 символов → пусто без запроса наружу. Nominatim — не чаще 1 запроса в секунду: фронт шлёт после паузы ввода ~400 мс.
- Шаги экрана «анализирую» (S4) API не шлёт: фронт ведёт их сам, пока ждёт ответ.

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
| `start_passport` | `POST /api/passports` | `{ address, areaM2, freeFrom, lat?, lon? }` (точка из геокодера; без неё в паспорте только данные арендодателя) | `{ passportId, placeId, shareToken }` |

Остальные роуты для вторичных экранов:
- `GET /api/map/grid?format=` → GeoJSON FeatureCollection ячеек 500 м: `properties: { id, score, district }` (упрощённая геометрия, ≤ 1,5 МБ, кэш).
- `GET /api/map/districts?format=` (необязательный, по умолчанию coffee) → GeoJSON районов + `{ population, tradeGrowthPct, bestScore }`.
- `POST /api/measurements/:id/simulate` (демо, только заказ своей сессии) → `MeasurementDetail` со статусом `done`, синтетика, `demo: true`.
- `GET /api/places?sessionId=` → сохранённые места `PlaceTeaser[]`.
- `GET /api/measurements?sessionId=` → `{ items: { measurementId, placeTitle, day, days, status: "scheduled" | "running" | "done" | "offline" }[] }`.
- `GET /api/passports/:id` → `PassportDetail` (только для сессии-владельца по `x-session-id`, иначе 404); `GET /api/p/:token` → публичная версия (без запросов арендаторов и без `passportId`) — изменено 20.12 (аудит).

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

### Аренда к рынку района (amal-patch-02 A4, docs/12; за флагом `SALES_BOT`, 20.12)
- `Fact` не меняли: бейдж из docs/12 §4 (`badge?: { tone; text }`) — это уже существующий `Fact.tag` (`{ text, tone: "good" | "bad" | "neutral" }`), отдельного поля `badge` нет.
- Флаг включён → в `PlaceDetail.sections[key="rent"]` после прежних фактов добавляются: «Медиана района, N объявл.» (`$/м²/мес`; если в районе < 15 объявлений — «Медиана по городу, N объявл.» с меткой «мало объявлений в районе») и, если в 1 км ≥ 5 объявлений, «Рядом (1 км), N объявл.» с `tag`: ≤ −5 % `good` «Аренда рядом на N % дешевле района», ≥ +5 % `bad` «… дороже района», иначе `neutral` «по рынку района». `source.id = "olx-rent-snapshot"`, `asOf` = дата снапшота OLX. Флаг выключен — ответ байт-в-байт как раньше.
- Снапшот: `data/rent_snapshot_2026-12-19.json` (`pnpm tsx scripts/rent-snapshot.ts` из `data/raw/derived/points.json`, OLX 19.12.2026). Изменено 20.12 (аудит, п. 9): это единственный источник аренды — медиана в карточке, фильтр бюджета шорт-листа и бейдж считаются по нему одинаково (`nearRent`, ≥ 5 объявлений в 1 км). Очистка: площадь 10–1000 м² обязательна, цена ≥ $50/мес, без посуточных, $1–150/м² и забор Тьюки по log($/м²) по городу (k = 1,5); район — район OLX; объявления на «кучах» (≥ 10 на одной координате) идут в медианы района и города, но не в «рядом». Медиана в карточке теперь в $/м²/мес (было $/мес по любым площадям).
- `ShortlistRequest.areaM2?: number` (новое необязательное поле, 20.12, аудит): площадь для бюджета аренды.
- `GET /api/rent/compare?placeId=&priceUsd=&areaM2=` → `RentCompareResponse` `{ districtMedianUsdM2, base: "district" | "city", nDistrict, nearMedianUsdM2 | null, nNear, offeredUsdM2?, deltaPct | null, tone | null, snapshotDate }`. Флаг выключен — 404. Инструмента Claude пока нет.

## 3. Контрольные значения (тесты бэкенда)
- **Пересчёт 20.12 (ночь):** соседи и якоря считаются с весом по расстоянию (соседние квадраты сетки): конкуренты/кластер — полный вес до 300/500 м, к 800/1000 м — 0; «дневной поток» под формат — `FORMAT_ANCHORS` (офисы, вузы, ТЦ, вокзалы для кофейни; больницы и клиники для аптеки и т. д.), до 300 м — 1, к 1 км — 0. Значения ниже — как вышли, без подгонки.
- **Пересчёт 20.12 (аудит, `docs/audit-2026-12-20.md` п. 8–15), без подгонки весов.** Изменено 20.12 (аудит): 2 845 POI на 40 «запасных» координатах сняты (п. 8); все компоненты — процентили по одной базе, живым ячейкам (п. 10); «пятак» = общепит в 500 м по точкам — то же число, что факт карточки (п. 13); «динамика» ранжируется по показанному росту торговых субъектов (п. 11); у Yangi Toshkent зарплата и динамика `null` → «нет данных», компоненты нейтральные 50 (п. 14); аренда — одна очищенная выборка $/м² (п. 9); EVOS и адреса считаются от двери/точки.
- **Пересчёт 20.12 (QA данных и оценки, п. 1–11), веса не трогали — исправлены входы и логика.** (1) «Жители рядом» = жители в 1,5 км из дасиметрии только по жилью (`cell_population.csv`, тот же источник, что факт «Жители в 500 м»), а не застроенная площадь (склады и заводы давали промзонам 93/100). (2) Конкуренция: где в 500 м меньше ⌈1 / доля формата в Overture⌉ точек любых категорий (кофейня 23, лаваш 48, минимаркет 41, аптека 129), «конкурентов нет» ничего не значит — компонента нейтральные 50, метка «мало данных о конкурентах»; при хорошем покрытии rival = 100 × доля мест, где конкурентов не меньше (ноль → 100, ничьи не делят ранг). (3) Метки кластера/конкурентов — по той же компоненте: ≥ 70 хорошо, ≤ 30 плохо, иначе нейтрально; «рискованно» в вердикте только вне сильной полосы и при ≥ 3 конкурентах, с правильным склонением. (4) Аренда: < 5 объявлений в 1 км → ставка = медиана района (n ≥ 15), «оценка по району»; с бюджетом места без данных — ниже мест, которые в бюджет влезают. (5) Ячейки без жителей и без единой точки в 500 м (70: Yangi Toshkent и окраина Бектемира) в шорт-листы не берутся, в карточке — «нет данных». (6) Один заголовок на место, независимо от шорт-листа. (7) Точки Overture: уверенность < 0,5 (3 130), CJK-дубли (10), разнородные кучи ≥ 5 точек ≥ 3 категорий (58 координат, 394 точки), одноимённые в 100 м (56) сняты; 60 переразмечены (торты/мороженое — не фастфуд, игровые клубы/кальянные/цветы — не кофейни, аптечные сети — аптеки, заводы — не офисы); 13 360 → 9 770. (8) `cell-C01395` — квадрат, а не EVOS: карта и шорт-лист дают одно число. (11) Метка «много/мало общепита» — по квартилям числа точек общепита в 500 м среди ячеек, где он есть (сейчас ≤ 2 мало, ≥ 7 много).
- `POST /api/shortlists { format: "coffee", districts: ["Chilonzor"] }` → C01465 (76) / C01464 (75) / C01400 (75) / C01399 (74); точные 76,4375 / 75,2375 / 74,70 / 73,7125. Изменено 20.12 (QA данных): было C01400 76 / C01465 76 / C01401 75 / C01265 74 (C01401 и C01265 поднимала застроенная площадь).
- `POST /api/shortlists { format: "coffee", districts: ["Chilonzor"], rentMaxUsd: 700 }` (запрос демо) → в бюджет влезает одна ячейка (C01397, $11/м² × 60 = $660): ставка остальных — медиана Чиланзара $20/м² × 60 м² = $1 200 > $700. Ответ — `relaxed: { rentMaxUsd: 700, extraPlaces: 3 }` и та же четвёрка 76 / 75 / 75 / 74, у всех в `reason` «Аренда — оценка по району.». Изменено 20.12 (QA данных, п. 4): было 76 / 76 / 75 / 74 с «Нет данных об аренде.» — фильтр пропускал ячейки без данных.
- `GET /api/places/<EVOS>` → скор кофейни 70 (было 72: точки почищены — общепит в 500 м 12 → 9, кафе рядом с весом 3,2 → 2,1, компонента кластера 39 → 26 «мало, кластер слабый»); `formats` от той же точки: лаваш 72, кофейня 70, аптека 70, минимаркет 56; жители 500 м ≈ 9 647; банкоматов 32, камер МВД 8; аренда — «Ставка аренды, медиана района» = 20 $/м²/мес («оценка по району»), объявлений в 1 км 3 («мало для медианы рядом»). Квадрат C01395 на карте и `cell-C01395` в шорт-листе — 68 (кофейня).
- Демо-места Чиланзара (кофейня): `cell-C01465` 76 «Чиланзар, у «Частная клиника Gatling Med»», `cell-C01464` 75 «Чиланзар, у Nordic International University», `cell-C01400` 75 «Чиланзар, у Turon Bank (ЦРУ)», `cell-C01399` 74 «Чиланзар, у «Чиланзарский Торговый центр»». `areaLine` — «Чиланзарский р-н, Ташкент» / «Chilonzor tumani, Toshkent».
- (до QA 20.12, устарело) `POST /api/shortlists { format: "coffee", districts: ["Chilonzor"], rentMaxUsd: 700 }` (запрос демо) → C01400 (76) / C01465 (76) / C01401 (75) / C01265 (74), у всех в `reason` «Нет данных об аренде.». Изменено 20.12 (аудит): раньше C01331 73 / C01530 72 / C01265 72 / C01401 72 и C01400 отсеивалась медианой по «куче» OLX без геокода ($4–$6 за склад); теперь у ячеек Чиланзара в топе нет ≥ 5 объявлений со своими координатами в 1 км. Фильтр: медиана $/м² в 1 км × `areaM2` запроса (нет — 60 м² для кофейни, `FORMAT_DEFAULT_AREA_M2`) ≤ `rentMaxUsd`; нет данных — место остаётся с подписью. Заголовки — ориентиры, никогда не id ячейки.
- (до QA 20.12, устарело) `POST /api/shortlists { format: "coffee", districts: ["Chilonzor"] }` → 4 лучших: C01400 (76), C01465 (76), C01401 (75), C01265 (74); точные 75,90 / 75,75 / 74,5625 / 74,3625. Порядок — по точному скору, при равенстве — по `daytime`; подпись равенства говорит, чем решено: «без округления чуть ниже» (точный) или «выше дневной поток». Изменено 20.12 (аудит): было C01400 74 / C01466 74 / C01331 73 / C01465 73.
- (до QA 20.12, устарело) `GET /api/places/<EVOS>` → скор кофейни 72 (изменено 20.12, аудит: было 69; теперь от двери EVOS, а не от центра квадрата — те же числа, что факты карточки; квадрат C01395 на карте — 70); `formats` — 4 формата от той же точки, по убыванию (кофейня 72 = `score`); секция `nearby`: «Похожие места рядом с учётом расстояния, как в оценке» = 3,2 с меткой «мало, кластер слабый» (метка — по этому числу, п. 13); секция `demand`: 43 места в 1 км; жители 500 м ≈ 9 647 (дасиметрия только по жилью, п. 12, `approx: true`), общепит в 500 м = 12, банкоматов 32, камер МВД 8; аренда — «Нет данных об аренде в 1 км».
- `GET /api/places/:id/measure-options` → 3 / 7 / 30 дней, цены 40 / 65 / 164 $ = 490 000 / 790 000 / 1 990 000 сум ÷ 12 118,67 (курс ЦБ 19.12). Изменено 20.12 (аудит, п. 15): было 69 / 99 / 158 / 429 $ с вариантом на 1 день — два прайса расходились; `POST /api/measurements` с `days < 3` → 400 `MIN_DAYS` и без флага.
- `POST /api/measurements/:id/simulate` своей сессии → `status: "done"`, `demo: true`; чужой сессии → 404.
- `GET /api/measurements/<демо>` → `demo: true`, сумма `hourly.weekday` ≈ 9 840.

**Добавлено 20.12 (день, оркестратор).** `PlaceSection.list[].url?: string` — ссылка на объявление. В секции `rent` теперь до 5 ближайших объявлений OLX об аренде коммерческих помещений в 1 км: `name` — заголовок объявления, `category` — «цена $/мес · площадь м²», `distanceM` — до точки (координаты OLX примерные). Объявления дешевле $50/мес отброшены. Для адреса (`pt-…`) оценка теперь считается от самой точки: конкуренты и якоря спроса — от неё, остальные компоненты — от квадрата 500 м.

**Добавлено 20.12 (вечер, оркестратор).** `GET /api/geocode?lat=&lon=` — обратный поиск: ближайший дом из справочника OSM в 150 м (`results` из 0–1 элемента, та же форма `GeocodeResponse`). `POST /api/photo` — `PhotoRequest {image: base64, mediaType: jpeg|png|webp, point?, format?, lang?}` → `PhotoResponse {text}`: разбор фото помещения словами (Claude Sonnet, vision), без чисел. Без ключа — 503 `no_model`, лимит 10 фото за 10 мин с IP — 429, токены идут в общий дневной бюджет чата.

### amal-patch-02 (20.12, ветка feat/upsell-camera, за флагом SALES_BOT / NEXT_PUBLIC_SALES_BOT)
- `MeasureOption` + необязательные `id`, `priceUzs`, `recommended`. С флагом `GET /api/places/:id/measure-options` отдаёт 3 дня 490 000 / неделя 790 000 ★ / месяц 1 990 000 сум (`price.unit = "сум"`); без флага — прежние 4 варианта в $. Цены — `packages/measure/src/pricing.ts`.
- `POST /api/measurements` с флагом и `days < 3` → `400 {error: {code: "MIN_DAYS"}}`. `MeasureDays` не сужали.
- `Slots.profile` (`BusinessProfileSlots`: concept, avgCheck, audience, peak, stage, competitorsFear, openBy, capexUsd) — профиль бизнеса, собирается после результата, ≤ 5 вопросов.
- Новая карточка `business_profile {profile: {title, facts[{key,label,value,assumed?}], audienceHint, whatCameraChecks[≤3], actions}}`. Клиент неизвестные типы карточек игнорирует.
- `measure_offer` + `pitch?: string[≤3]` (почему этот тариф) и `measurementId?` — предложение продлить уже идущий замер; кнопка → `order_measure {placeId, measurementId, extendToDays: 7}`.
- Демо-замер на 3 дня с флагом — только будни (`hourly.weekend` = null).

### Аудит безопасности 20.12 — изменено 20.12 (аудит)
- `PublicPassport` = `PassportDetail` без `requests` и без `passportId` (id открывал приватный паспорт). Фронт его не использовал. Факт «Площадь» в паспорте: `source.id = "landlord"` (раньше `landlord-session-<sid>` — утечка сессии владельца).
- `GET /api/passports/:id` и `GET /api/measurements/:id` проверяют `x-session-id`: чужой паспорт/заказ → 404. Демо-замеры видны всем. Фронт уже шлёт заголовок.
- `shareToken` новых паспортов — 128 бит, base64url, 22 символа. Старые 8-символьные токены продолжают работать.
- Ошибки REST: `{ error: { code, message } }`, `code` — snake_case, `message` — из словаря на языке запроса (`lang` в теле или `?lang=`), без сырых текстов zod/Supabase. Коды: `bad_request`, `bad_date`, `min_days` (было `MIN_DAYS`), `not_found`, `rate_limited` (429 + `Retry-After`), `not_configured`, `internal`.
- `POST /api/measurements`: несуществующая дата (2026-02-30), дата раньше сегодняшней по Ташкенту или дальше года → 400 `bad_date`; срок, которого нет в текущих тарифах (с SALES_BOT — меньше 3 дней) → 400 `min_days`.
- Лимиты записи (по `x-session-id` + потолок по IP), превышение → 429 `rate_limited`: `/api/shortlists` 30/10 мин, `/api/passports` 5/10 мин, `/api/measurements` 10/10 мин, `/api/photo` 10/10 мин (сессия — cookie `nuqta_sid` или `x-session-id`); `/api/p/:token` — 60/мин с IP.
- Чат: запросы без cookie `nuqta_sid` считаются вместе по IP (60/10 мин); `deep` — 5 ходов в час на сессию и только с cookie, сверх — ход на Haiku (формат ответа тот же). Дневной бюджет токенов резервируется до хода.

### QA прода 20.12 — изменено 20.12 (QA, M2–M6)
- **Сессия.** `x-session-id`, `?sessionId=` и `sessionId` в теле `/api/chat` — только uuid (фронт и так шлёт `crypto.randomUUID()`). Зарезервированный демо-id `demo` клиенту не принадлежит → 400 `bad_request` везде; демо-данные только на чтение: демо-замер виден всем, `POST /api/measurements/:id/simulate` на демо-замер → 404, демо-паспорт по id не отдаётся (публичная версия — по токену `/api/p/:token`). Старый не-uuid id принимается, только если совпадает с подписанной cookie `nuqta_sid`.
- **Cookie `nuqta_sid`** подписана HMAC: значение `<uuid>.<подпись>`. Неподписанная (старая) или подделанная — как без cookie (корзина по IP), в ответе чата/фото приходит новая подписанная. Лимиты записи и фото по сессии считаются по cookie, если она есть (смена `x-session-id` лимит не сбрасывает).
- `GET /api/compare`: 2–4 **разных** id (дубли убираются; больше 4 → 400), лимит 120/10 мин с IP.
- `POST /api/requests/parse`: лимит 30/10 мин на сессию + 300 с IP; тело ≤ 16 КБ (413 `too_large`).
- `POST /api/chat` и `POST /api/requests/parse`: `content-type` не `application/json` → 415 `unsupported_media_type`; тело чата ≤ 64 КБ (413).
- `StartPassportRequest`: `address` 1..200 символов, `areaM2` 1..10 000, `freeFrom` — дата `YYYY-MM-DD` или текст ≤ 40; управляющие и bidi-символы (U+202A–202E, U+2066–2069, LRM/RLM/ALM) вырезаются, края обрезаются.
- `GET /api/rent/compare`: `priceUsd` 1..1 000 000, `areaM2` 1..10 000, иначе 400; ответ всегда проходит `RentCompareResponse`.
- `POST /api/measurements`: целое `days`, которого нет в тарифах (например 2), → 400 `min_days` (раньше `bad_request`).
- `POST /api/photo`: base64 проверяется (алфавит, длина, сигнатура JPEG/PNG/WebP) до вызова модели → 400 `bad_image`; другие коды — `no_model` (503, нет ключа или дневного бюджета), `photo_failed` (502), `rate_limited` (429). Тексты из словаря `lib/http.ts`. Перед вызовом — резерв 8 000 токенов в дневном бюджете (как у чата).
- Приватные ответы (`/api/places`, `/api/measurements*`, `/api/passports*`, `/api/shortlists`, `/api/chat/history`, `/api/chat/threads`, `/api/photo`) — `cache-control: private, no-store`.
- Неизвестный `/api/*` → 404 `{ error: { code: "not_found", message } }` (JSON, не HTML).
- Новые коды ошибок: `unsupported_media_type` (415), `too_large` (413), `bad_image` (400), `no_model` (503), `photo_failed` (502).

### Камера → сервис — добавлено 23.12
- `POST /api/measurements/:id/camera` (владелец замера, `x-session-id`) → `CameraTokenResponse` с ключом камеры. Ключ — HMAC от id замера: нигде не хранится, действует только для этого замера, отдельно не отзывается. Чужой или демо-замер → 404.
- `POST /api/measurements/:id/camera/windows`, `Authorization: Bearer <ключ>`, тело `CameraUpload` (окна по 15 минут, только агрегаты) → `CameraUploadResponse`. Повтор того же окна заменяет его, а не прибавляет; неполное окно не затирает хорошее. Неверный ключ → 401 `unauthorized`. Замер закрепляется за первой камерой, приславшей окно; другая камера получает 400, даже если обе начали одновременно.
- Окна шлют `services/cv/count.py` и страница `/cameras?measurement=:id`. Страница: `cameraId` — `web-<uuid>` устройства; прохожие — линия `sidewalk`, направление `both`; в режиме двери ещё линия `door`, `enter` и `leave` (в поток не входят). Машины, прошедшие линию `sidewalk`, — в `cars` (`state: passing`): `model` — марка из `car-names.json` или `other`, если не разглядели или распознавание марок выключено; в режиме двери машин нет. В отчёте доли — среди узнанных и от 100 машин; индекс дохода считается при показе по `packages/measure/src/carPrices.ts` (цена относительно Cobalt, не больше 3) и только если цена известна у 90% узнанных.
- `MeasurementDetail.camera?: { lastWindowAt, windows }` есть, когда камера прислала данные. Статус считается по ним: `running`; `offline` — тишина дольше 45 минут; `done` — срок замера вышел.
- Час попадает в отчёт, если годны не меньше 3 окон из 4, итог за день — если есть не меньше 14 часов из 17. Иначе прочерк, числа не додумываются.
- `POST /api/measurements/:id/simulate` после первых данных камеры → 400 `bad_request`: синтетика не затирает настоящий замер.
