// Place-билдер: шорт-лист, карточка места и факты паспорта для любой ячейки/точки, любого формата, ru/uz.
// Каждое число — Fact с источником. Тексты — шаблоны из i18n.ts по числам (без LLM).
import type {
  CompareResponse, ComponentKey, Fact, FactTag, Format, Lang, MiniMap, PlaceDetail, PlaceTeaser, ShortlistRequest, SourceRef,
} from "@nuqta/contracts";
import { FORMAT_AGGLOMERATION, FORMAT_ANCHORS, distanceWeight, pointCell, roundHalfDown, scoreCell, shortlist as rankShortlist, statsMissing, type Cell, type ScoredCell, type ShortlistEntry } from "@nuqta/score";
import { scoreBand } from "./band";
import { ANCHOR_GROUP, DISTRICT_NAMES, PLACE_DICT, areaLine, districtName, landmarkText, type AnchorGroup } from "./i18n";
import { compareRent, type RentComparison } from "./rent";
import { COMPETITOR_CATS, FOOD_CATS, cellAt, distanceM, populationInRadius, rentNear, type GridRow, type Poi, type World } from "./world";

export const FACT_RADIUS_M = 500;
export const NEAR_COMPETITOR_M = 300;
/** Полуширина квадрата сетки 500 м ≈ радиус зоны поиска вокруг центра. */
export const SEARCH_ZONE_M = 250;
const FORMATS: Format[] = ["coffee", "lavash", "pharmacy", "minimarket"];

/** Именованные точки демо: адрес не центр ячейки, а конкретная дверь. Ячейка C01395 при этом остаётся своим местом
 * (cell-C01395 = квадрат 500 м, его оценка = оценка на карте), а дверь — отдельным (QA 20.12, п. 8: раньше ячейка подменялась на EVOS,
 * и шорт-лист показывал 72, а карта для той же ячейки — 70). */
export const PINNED: Record<string, { cellId: string; lat: number; lon: number; title: string; measurementId?: string }> = {
  // Демо-паспорт арендодателя (packages/fixtures/data/passport-katortol-12.json), та же дверь, что у EVOS.
  "katortol-12": { cellId: "C01395", lat: 41.27941, lon: 69.19804, title: "Катартал, 12", measurementId: "ms-demo-katortol-7d" },
  "evos-chilanzar": { cellId: "C01395", lat: 41.27941, lon: 69.19804, title: "EVOS Chilanzar", measurementId: "ms-demo-evos-7d" },
};

export type PlaceRef = { placeId: string; cellId: string; lat: number; lon: number; pinned?: (typeof PINNED)[string] };

/** placeId: «evos-chilanzar» | «cell-C01331» | «pt-41.27941_69.19804» (адрес по геокодеру). */
export function resolvePlace(world: World, placeId: string): PlaceRef | null {
  const pin = PINNED[placeId];
  if (pin) return { placeId, cellId: pin.cellId, lat: pin.lat, lon: pin.lon, pinned: pin };
  const cell = /^cell-(C\d+)$/.exec(placeId)?.[1];
  if (cell) {
    const g = world.grid.get(cell);
    return g && world.cellById.has(cell) ? { placeId, cellId: cell, lat: g.lat, lon: g.lon } : null;
  }
  const pt = /^pt-(-?\d+(?:\.\d+)?)_(-?\d+(?:\.\d+)?)$/.exec(placeId);
  if (pt) {
    const lat = Number(pt[1]), lon = Number(pt[2]);
    const g = cellAt(world, lat, lon);
    return g && world.cellById.has(g.id) ? { placeId, cellId: g.id, lat, lon } : null;
  }
  return null;
}

/** Объявления об аренде рядом: в радиусе 1 км, из того же очищенного набора, что медиана (rent.ts cleanRent). */
const LISTINGS_RADIUS_M = 1000;

export const pointPlaceId = (lat: number, lon: number) => `pt-${lat.toFixed(5)}_${lon.toFixed(5)}`;
export const placeIdForCell = (cellId: string) => `cell-${cellId}`;

function src(world: World, key: keyof World["sources"], lang: Lang): SourceRef {
  const s = world.sources[key];
  return { ...s, name: PLACE_DICT[lang].sourceName[s.id] ?? s.id };
}

function fact(label: string, value: number | string, source: SourceRef, extra: { unit?: string; approx?: boolean; tag?: FactTag } = {}): Fact {
  return { label, value, source, ...(extra.unit ? { unit: extra.unit } : {}), ...(extra.approx ? { approx: true } : {}), ...(extra.tag ? { tag: extra.tag } : {}) };
}

// ---------- Ориентиры (заголовки адресов) ----------
const LANDMARK_RANK: Record<string, number> = {
  shopping_mall: 6, food_and_beverage_store: 5, department_store: 5, college_university: 4, hospital: 4, park: 4,
  fast_food_restaurant: 3, restaurant: 3, cafe: 3, coffee_shop: 3, bank_or_credit_union: 3, hotel: 3, pharmacy_and_drug_store: 2,
};
/** Название из данных: без внешних кавычек, внутренние прямые кавычки — пробел («Cafe"BAZAR» → «Cafe BAZAR»). */
const clean = (s: string) => s.replace(/^["'«]+|["'»]+$/g, "").replace(/"+/g, " ").replace(/\s+/g, " ").trim();

/** Категории, которые не годятся в ориентир: заводы, склады (QA 20.12, п. 7). */
const NOT_LANDMARK_CAT = new Set(["manufacturer", "b2b_transportation_and_storage_service", "supplier_or_distributor", ""]);
const DISTRICT_WORDS = new Set(Object.entries(DISTRICT_NAMES).flatMap(([k, v]) => [k, v.ru, v.uz].map((x) => x.toLowerCase())));
/** Мусор в роли ориентира: название = район («Бектемир, у Bektemir»), «… by Sergeli», сайт («mediofarm.tj», «Bakinka.uz»), адрес вместо названия. */
export function junkLandmark(name: string): boolean {
  const n = name.toLowerCase();
  if (DISTRICT_WORDS.has(n) || ["tashkent", "toshkent", "ташкент"].includes(n)) return true;
  const by = /\bby\s+(.+)$/iu.exec(name);
  if (by && DISTRICT_WORDS.has(by[1]!.toLowerCase())) return true;
  if (/\.(?:uz|tj|ru|kz|com|org|net|info)\b/iu.test(name)) return true;
  if (/(?:^|\s)(?:ул\.|улица|ko['ʻ‘’]?chasi)\s*\S*\s*\d/iu.test(name)) return true;
  return false;
}

/** Ориентир для заголовка: сначала уверенные известные места в 300 м; нет — любые уверенные точки в 500 м. taken(name) — имя уже у соседнего места. */
export function landmark(world: World, lat: number, lon: number, taken: (name: string) => boolean = () => false): string | null {
  const pick = (radiusM: number, minConf: number, rankOf: (cat: string) => number | undefined) => {
    let best: { name: string; s: number } | null = null;
    for (const { item, d } of world.pois.within(lat, lon, radiusM)) {
      const rank = NOT_LANDMARK_CAT.has(item.cat) ? undefined : rankOf(item.cat);
      const name = clean(item.name);
      if (!rank || item.conf < minConf || name.length < 3 || name.length > 36 || /^\d/.test(name) || junkLandmark(name) || taken(name)) continue;
      const s = rank - d / 100;
      if (!best || s > best.s || (s === best.s && name < best.name)) best = { name, s };
    }
    return best?.name ?? null;
  };
  return pick(300, 0.7, (c) => LANDMARK_RANK[c]) ?? pick(500, 0.6, (c) => LANDMARK_RANK[c] ?? 1);
}

/** Одно имя ориентира на ячейку, не зависящее от шорт-листа (QA 20.12, п. 6): ячейки по id, имя, уже занятое ячейкой ближе 1,5 км, не берём.
 * Рядом (500 м) ориентира нет — ближайший в 2 км с расстоянием: «800 м от …», а не одинаковое «центр квартала». Карточка и шорт-лист читают одно и то же. */
export const LANDMARK_UNIQUE_M = 1500;
export const LANDMARK_FAR_M = 2000;
export type CellLandmark = { name: string; farM?: number } | null;
const cellLandmarkCache = new WeakMap<World, Map<string, CellLandmark>>();
function farLandmark(world: World, lat: number, lon: number): { name: string; farM: number } | null {
  for (const { item, d } of world.pois.within(lat, lon, LANDMARK_FAR_M)) {
    const name = clean(item.name);
    if (d <= 500 || NOT_LANDMARK_CAT.has(item.cat) || item.conf < 0.6 || name.length < 3 || name.length > 36 || /^\d/.test(name) || junkLandmark(name)) continue;
    return { name, farM: Math.round(d / 100) * 100 };
  }
  return null;
}
export function cellLandmarks(world: World): Map<string, CellLandmark> {
  let out = cellLandmarkCache.get(world);
  if (out) return out;
  out = new Map();
  const used = new Map<string, { lat: number; lon: number }[]>();
  for (const c of [...world.cells].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const lm = landmark(world, c.lat, c.lon, (name) => (used.get(name) ?? []).some((p) => distanceM(p.lat, p.lon, c.lat, c.lon) < LANDMARK_UNIQUE_M));
    out.set(c.id, lm ? { name: lm } : farLandmark(world, c.lat, c.lon));
    if (lm) used.set(lm, [...(used.get(lm) ?? []), { lat: c.lat, lon: c.lon }]);
  }
  cellLandmarkCache.set(world, out);
  return out;
}

/** Заголовок места: закреплённая дверь — своё имя; квадрат — канонический ориентир ячейки; адрес — ближайший ориентир у точки. */
export function placeTitle(world: World, ref: PlaceRef, lang: Lang): string {
  if (ref.pinned) return ref.pinned.title;
  const d = PLACE_DICT[lang];
  const district = districtName(world.grid.get(ref.cellId)!.district, lang);
  const pt = ref.placeId.startsWith("cell-") ? null : landmark(world, ref.lat, ref.lon);
  const lm: CellLandmark = pt ? { name: pt } : ref.placeId.startsWith("cell-") ? (cellLandmarks(world).get(ref.cellId) ?? null) : null;
  if (!lm) return d.quarter(district);
  return lm.farM ? d.farFrom(district, landmarkText(lm.name, lang), lm.farM) : d.near(district, landmarkText(lm.name, lang));
}

// ---------- Факты вокруг точки ----------
export type Surroundings = {
  population: number | null; food: number; atms: number; cameras: number;
  competitors300: number; competitors500: number; competitorList: { name: string; distanceM: number; category: string }[];
  rent: { medianUsdM2: number; n: number } | null;
  /** Конкуренты до внешнего края кольца (соседние квадраты), без веса. */
  competitorsRing: number;
  /** Якоря спроса формата в 1 км: всего, по группам и ближайшие значимые. */
  anchors: { total: number; byGroup: Partial<Record<AnchorGroup, number>>; list: { name: string; distanceM: number; group: AnchorGroup }[] };
};

export function surroundings(world: World, lat: number, lon: number, format: Format): Surroundings {
  const pois = world.pois.within(lat, lon, FACT_RADIUS_M);
  const comp = pois.filter((p) => COMPETITOR_CATS[format].has(p.item.cat));
  const ag = FORMAT_AGGLOMERATION[format];
  const ringComp = world.pois.within(lat, lon, ag.ringM).filter((p) => COMPETITOR_CATS[format].has(p.item.cat)).length;
  const an = FORMAT_ANCHORS[format];
  const anchorPois = world.pois.within(lat, lon, an.ringM).filter((p) => (an.cats[p.item.cat] ?? 0) > 0);
  const byGroup: Partial<Record<AnchorGroup, number>> = {};
  for (const p of anchorPois) {
    const g = ANCHOR_GROUP[p.item.cat] ?? "other";
    byGroup[g] = (byGroup[g] ?? 0) + 1;
  }
  // Ближайшие значимые: вес категории × вес расстояния, без мусорных названий.
  const anchorList = anchorPois
    .map((p) => ({ p, w: (an.cats[p.item.cat] ?? 0) * distanceWeight(p.d, an.radiusM, an.ringM), name: clean(p.item.name) }))
    .filter((x) => x.w > 0 && x.name.length >= 3 && x.name.length <= 48)
    .sort((a, b) => b.w - a.w || a.p.d - b.p.d)
    .filter((x, i, all) => all.findIndex((y) => y.name === x.name) === i)
    .slice(0, 5)
    .map((x) => ({ name: x.name, distanceM: Math.round(x.p.d), group: ANCHOR_GROUP[x.p.item.cat] ?? ("other" as AnchorGroup) }));
  return {
    population: populationInRadius(world, lat, lon, FACT_RADIUS_M),
    food: pois.filter((p) => FOOD_CATS.has(p.item.cat)).length,
    atms: world.atms.within(lat, lon, FACT_RADIUS_M).length,
    cameras: world.cameras.within(lat, lon, FACT_RADIUS_M).length,
    competitors300: comp.filter((p) => p.d <= NEAR_COMPETITOR_M).length,
    competitors500: comp.length,
    // Одно имя — одна строка (QA 20.12, п. 10: «My Club - Chill&Play» дважды): ближайшая.
    competitorList: comp
      .filter((p, i) => comp.findIndex((q) => clean(q.item.name) === clean(p.item.name)) === i)
      .slice(0, 5)
      .map(({ item, d }: { item: Poi; d: number }) => ({ name: clean(item.name), distanceM: Math.round(d), category: item.cat })),
    rent: rentNear(world, lat, lon),
    competitorsRing: ringComp,
    anchors: { total: anchorPois.length, byGroup, list: anchorList },
  };
}

/** Полосы компоненты 0–100 для меток фактов: ≥ 70 — хорошо, ≤ 30 — плохо, между — нейтрально (QA 20.12, п. 3). */
export const TAG_GOOD = 70;
export const TAG_BAD = 30;
/** «Рискованно» в вердикте — только при плохой компоненте конкуренции и хотя бы стольких конкурентах рядом. */
export const RISKY_MIN_COMPETITORS = 3;

/** Метка и риск по конкуренции — из той же компоненты, что в оценке (QA 20.12, п. 3: «рынок насыщен» стоял при компоненте 96).
 * value — компонента 0–100; known = false — точек вокруг мало, про конкурентов судить нельзя (п. 2). n — конкуренты рядом штуками (для текста). */
export type CompetitionRead = { weighted: number; n: number; tag: FactTag; risky: boolean };
export function competitionRead(format: Format, weighted: number, value: number, known: boolean, n: number, lang: Lang): CompetitionRead {
  const t = PLACE_DICT[lang].tags;
  const a = FORMAT_AGGLOMERATION[format];
  if (!known) return { weighted, n, tag: { text: t.thinData, tone: "neutral" }, risky: false };
  const risky = value <= TAG_BAD && n >= RISKY_MIN_COMPETITORS;
  if (a.kind === "cluster") {
    const sat = weighted > a.nSat;
    const tag: FactTag = value >= TAG_GOOD ? { text: t.clusterGood, tone: "good" }
      : value <= TAG_BAD ? { text: sat ? t.clusterSaturated : t.clusterWeak(weighted), tone: "bad" }
      : { text: t.clusterMid(sat), tone: "neutral" };
    return { weighted, n, tag, risky: risky && sat };
  }
  const tag: FactTag = value >= TAG_GOOD ? { text: weighted === 0 ? t.noCompetitors : t.fewCompetitors, tone: "good" }
    : value <= TAG_BAD ? { text: t.shareDemand, tone: "bad" }
    : { text: t.rivalMid, tone: "neutral" };
  return { weighted, n, tag, risky };
}

function densityTag(world: World, district: string, population: number, lang: Lang): FactTag | undefined {
  const dd = world.districtDensity.get(district);
  if (!dd) return undefined;
  const ratio = population / (Math.PI * FACT_RADIUS_M ** 2) / dd;
  const t = PLACE_DICT[lang].tags;
  if (ratio > 1.15) return { text: t.aboveDistrict, tone: "good" };
  if (ratio < 0.85) return { text: t.belowDistrict, tone: "bad" };
  return { text: t.atDistrict, tone: "neutral" };
}

/** Вердикт по полосе оценки (QA 20.12, п. 3): «рискованно» не ставим рядом с сильной оценкой; данных нет — так и говорим (п. 5). */
export function verdictFor(score: number, read: Pick<CompetitionRead, "n" | "risky">, format: Format, lang: Lang, noData = false): string {
  const v = PLACE_DICT[lang].verdict;
  if (noData) return v.noData;
  const band = scoreBand(score);
  if (read.risky && band !== "strong") return v.risky(format, read.n);
  return v[band](format);
}

/** Пороги метки «много / мало общепита рядом» — из распределения (QA 20.12, п. 11): квартили числа точек общепита в 500 м
 * среди живых ячеек, где общепит есть (нули — поля и промзоны — порог не тянут вниз). */
const foodCutsCache = new WeakMap<World, { weak: number; strong: number }>();
export function foodTagCuts(world: World): { weak: number; strong: number } {
  let c = foodCutsCache.get(world);
  if (!c) {
    const xs = world.cells.map((x) => x.components.coffee.pyatak.raw ?? 0).filter((x) => x > 0).sort((a, b) => a - b);
    const q = (p: number) => xs[Math.min(xs.length - 1, Math.max(0, Math.ceil(p * xs.length) - 1))] ?? 0;
    c = { weak: q(0.25), strong: q(0.75) };
    foodCutsCache.set(world, c);
  }
  return c;
}

export function componentLabel(k: ComponentKey, format: Format, lang: Lang): string {
  const d = PLACE_DICT[lang];
  return k === "competition" && FORMAT_AGGLOMERATION[format].kind === "cluster" ? d.clusterComponent : d.components[k];
}

const comp = (s: ScoredCell, k: ComponentKey) => s.components.find((c) => c.key === k)!;
const displayPct = (s: ScoredCell, k: ComponentKey) => roundHalfDown(comp(s, k).contribution / (comp(s, k).weight || 1));
const exact = (x: number, lang: Lang, digits = 2) => (lang === "ru" ? x.toFixed(digits).replace(".", ",") : x.toFixed(digits));

/** Оценки всех форматов для того же «места», что и основная оценка (для адреса и закреплённой двери — от точки). */
export function formatScores(world: World, cellId: string, cell: Cell = world.cellById.get(cellId)!): { format: Format; score: number }[] {
  const c = cell;
  return FORMATS.map((f) => ({ format: f, score: scoreCell(c, f).score })).sort((a, b) => b.score - a.score || FORMATS.indexOf(a.format) - FORMATS.indexOf(b.format));
}

// ---------- Карточка места ----------
/** Для адреса (pt-…) и закреплённой двери (EVOS) — оценка от самой точки: конкуренты, якоря и общепит считаются от неё,
 * а не от центра квадрата, — те же числа, что факты карточки (аудит 20.12, п. 13). */
export function cellFor(world: World, ref: PlaceRef): Cell {
  const base = world.cellById.get(ref.cellId)!;
  if (!ref.placeId.startsWith("pt-") && !ref.pinned) return base;
  const pois = world.pois.within(ref.lat, ref.lon, 1100).map((x) => x.item);
  return pointCell(world.cells, base, ref.lat, ref.lon, pois);
}

/** Ячейки для шорт-листа — те же, что на карте (QA 20.12, п. 8): закреплённые двери в шорт-лист не подставляются. */
export function placeCells(world: World): Cell[] {
  return world.cells;
}

/** Опции карточки. rentBadge — бейдж «дороже/дешевле района» (docs/12), приложение передаёт salesBotOn(); пакет env не читает. */
export type BuildPlaceOptions = { rentBadge?: boolean };

/** Сравнение аренды для места: null, если места нет или нет снапшота. */
export function rentComparisonFor(world: World, placeId: string): RentComparison | null {
  const ref = resolvePlace(world, placeId);
  if (!ref || !world.rentMarket) return null;
  return compareRent(world.rentMarket, world.grid.get(ref.cellId)!.district, ref.lat, ref.lon);
}

/** Факты сравнения: медиана района (или города, если в районе < 15) и медиана в 1 км с бейджем; < 5 рядом — без второго факта. */
export function rentCompareFacts(world: World, placeId: string, lang: Lang): Fact[] {
  const c = rentComparisonFor(world, placeId);
  if (!c) return [];
  const d = PLACE_DICT[lang];
  const source: SourceRef = { id: "olx-rent-snapshot", name: d.sourceName["olx-rent-snapshot"]!, asOf: c.snapshotDate };
  const facts: Fact[] = [
    c.base === "district"
      ? fact(d.rentCmp.districtMedian(c.nDistrict), c.districtMedianUsdM2, source, { unit: d.rentCmp.unit })
      : fact(d.rentCmp.cityMedian(c.nDistrict), c.districtMedianUsdM2, source, { unit: d.rentCmp.unit, tag: { text: d.rentCmp.fewInDistrict, tone: "neutral" } }),
  ];
  if (c.near) {
    const p = Math.abs(c.near.deltaPct);
    const text = c.near.tone === "good" ? d.rentCmp.cheaper(p) : c.near.tone === "bad" ? d.rentCmp.pricier(p) : d.rentCmp.atMarket;
    facts.push(fact(d.rentCmp.near(c.near.n), c.near.medianUsdM2, source, { unit: d.rentCmp.unit, approx: true, tag: { text, tone: c.near.tone } }));
  }
  return facts;
}

export function buildPlace(world: World, placeId: string, format: Format = "coffee", lang: Lang = "ru", opts: BuildPlaceOptions = {}): PlaceDetail | null {
  const ref = resolvePlace(world, placeId);
  if (!ref) return null;
  const d = PLACE_DICT[lang];
  const g: GridRow = world.grid.get(ref.cellId)!;
  const r = g.row;
  const placeCell = cellFor(world, ref);
  const scored = scoreCell(placeCell, format);
  const s = surroundings(world, ref.lat, ref.lon, format);
  const pop = world.cellPopulation.get(ref.cellId);
  const dist = world.districts.get(g.district);
  const weighted = comp(scored, "competition").raw ?? 0;
  const compKnown = placeCell.components[format].competition.known !== false;
  const cr = competitionRead(format, weighted, displayPct(scored, "competition"), compKnown, s.competitorsRing, lang);
  const n = (v: string | undefined) => Number(v ?? 0);

  const people: Fact[] = [];
  // Жители неизвестны (Yangi Toshkent: нет зданий в данных) — «нет данных», а не пропуск (QA 20.12, п. 5).
  people.push(s.population !== null
    ? fact(d.f.residents, s.population, src(world, "dasy", lang), { unit: d.units.people, approx: true, tag: densityTag(world, g.district, s.population, lang) })
    : fact(d.f.residents, d.noData, src(world, "dasy", lang)));
  if (pop?.women != null) people.push(fact(d.f.women, Math.round(pop.women * 1000) / 10, src(world, "meta", lang), { unit: d.units.pct, approx: true }));
  if (pop?.youth != null) people.push(fact(d.f.youth, Math.round(pop.youth * 1000) / 10, src(world, "meta", lang), { unit: d.units.pct, approx: true }));
  people.push(fact(d.f.buildings, n(r.buildings), src(world, "buildings", lang)), fact(d.f.apartments, n(r.apartment_blocks), src(world, "buildings", lang)));

  // «Пятак»: факт = сырое значение компоненты оценки (общепит в 500 м от той же точки), метка — по квартилям города (foodTagCuts).
  const foodN = comp(scored, "pyatak").raw ?? s.food;
  const cuts = foodTagCuts(world);
  const isCluster = FORMAT_AGGLOMERATION[format].kind === "cluster";
  const nearby: Fact[] = [
    fact(d.f.food, foodN, src(world, "overture", lang), { tag: foodN >= cuts.strong ? { text: d.tags.strongCluster, tone: "good" } : foodN <= cuts.weak ? { text: d.tags.weakCluster, tone: "bad" } : undefined }),
    // Метка кластера/конкурентов — на том числе, по которому считается компонента (с весом по расстоянию).
    fact(d.f.weightedNeighbours(format, isCluster), Math.round(weighted * 10) / 10, src(world, "overture", lang), { tag: cr.tag }),
    fact(d.f.competitors300(format), s.competitors300, src(world, "overture", lang)),
    fact(isCluster ? d.f.cluster500(format) : d.f.competitors500(format), s.competitors500, src(world, "overture", lang)),
    fact(d.f.competitorsRing(format, FORMAT_AGGLOMERATION[format].ringM), s.competitorsRing, src(world, "overture", lang)),
    fact(d.f.atms, s.atms, src(world, "atm", lang)),
    fact(d.f.cameras, s.cameras, src(world, "mvd", lang)),
  ];
  // Кто приносит клиентов: якоря спроса формата (та же таблица FORMAT_ANCHORS, что и «дневной поток» в оценке).
  const daytimePct = displayPct(scored, "daytime");
  const groups = (Object.entries(s.anchors.byGroup) as [AnchorGroup, number][]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const demand: Fact[] = [
    fact(d.f.anchorsTotal, s.anchors.total, src(world, "overture", lang), {
      tag: daytimePct >= 70 ? { text: d.tags.demandStrong(format), tone: "good" } : daytimePct <= 30 ? { text: d.tags.demandWeak, tone: "bad" } : undefined,
    }),
    ...groups.map(([g, n]) => fact(d.f.anchorGroup[g], n, src(world, "overture", lang))),
  ];
  const demandList = s.anchors.list.map((a) => ({ name: a.name, distanceM: a.distanceM, category: d.anchorKind[a.group] }));
  const sections: PlaceDetail["sections"] = [
    { key: "people", title: d.sections.people, facts: people },
    { key: "nearby", title: d.sections.nearby, facts: nearby, ...(s.competitorList.length ? { list: s.competitorList } : {}) },
    { key: "demand", title: d.sections.demand, facts: demand, ...(demandList.length ? { list: demandList } : {}) },
    // Нет статистики района (Yangi Toshkent): подставленную медиану не показываем как официальную (аудит 20.12, п. 14).
    { key: "money", title: d.sections.money, facts: [statsMissing(r)
      ? fact(d.f.wage, d.noData, src(world, "egovWage", lang))
      : fact(d.f.wage, n(r.avg_monthly_wage_msb_mln), src(world, "egovWage", lang), { unit: d.units.wage })] },
  ];
  if (dist) {
    sections.push({ key: "district", title: d.sections.district, facts: [
      fact(d.f.districtPop, Math.round(n(dist.population_k) * 1000), src(world, "siat246", lang), { unit: d.units.people }),
      fact(d.f.tradeGrowth, n(dist.trade_growth_pct), src(world, "siat2157", lang), { unit: d.units.pct }),
      fact(d.f.newMsb, n(dist.new_small_biz_per_1000), src(world, "siat2157", lang)),
    ] });
  }
  // Помещения, которые сдаются рядом (OLX): ссылка на объявление, цена и площадь. Координаты OLX примерные.
  const listings = world.rent.within(ref.lat, ref.lon, LISTINGS_RADIUS_M)
    .filter((x) => x.item.url)
    .sort((a, b) => a.d - b.d)
    .slice(0, 5)
    .map((x) => ({
      name: x.item.title || d.f.rentListing,
      distanceM: Math.round(x.d / 10) * 10,
      category: [`${roundHalfDown(x.item.priceUsd)} ${d.units.usdMonth}`, x.item.areaM2 ? `${x.item.areaM2} ${d.units.m2}` : ""].filter(Boolean).join(" · "),
      url: x.item.url!,
    }));
  // Ставка $/м²/мес — та же медиана, что в фильтре бюджета шорт-листа и в бейдже (rent.ts nearRent).
  const cmp = opts.rentBadge ? rentCompareFacts(world, ref.placeId, lang) : [];
  const badgeHasNear = cmp.length > 1;
  // Объявлений в 1 км < 5: медианы рядом нет — ставка = медиана района (оценка), объявления (если есть) считаем, но «нет данных» не пишем (QA 20.12, п. 4).
  const nearCount = world.rent.within(ref.lat, ref.lon, LISTINGS_RADIUS_M).length;
  const cellRent = world.cellById.get(ref.cellId)!;
  const rentFacts: Fact[] = s.rent
    ? [
      ...(badgeHasNear ? [] : [fact(d.f.rentMedian, s.rent.medianUsdM2, src(world, "rent", lang), { unit: d.rentCmp.unit, approx: true, tag: { text: d.tags.approxCoords, tone: "neutral" } })]),
      fact(d.f.rentListings, s.rent.n, src(world, "rent", lang)),
    ]
    : [
      // С бейджем медиана района уже стоит фактом сравнения (rentCompareFacts) — второй раз не показываем.
      ...(cellRent.rentEstimated && cellRent.rentUsdM2 != null && cmp.length === 0
        ? [fact(d.f.rentDistrict, cellRent.rentUsdM2, src(world, "rent", lang), { unit: d.rentCmp.unit, approx: true, tag: { text: d.tags.rentDistrictEstimate, tone: "neutral" } })]
        : []),
      ...(nearCount > 0 ? [fact(d.f.rentListings, nearCount, src(world, "rent", lang), { tag: { text: d.tags.fewListings, tone: "neutral" } })] : []),
    ];
  if (rentFacts.length === 0) rentFacts.push(fact(d.f.rentUnknown, "—", src(world, "rent", lang)));
  rentFacts.push(...cmp);
  sections.push({ key: "rent", title: d.sections.rent, facts: rentFacts, ...(listings.length ? { list: listings } : {}) });

  return {
    placeId: ref.placeId,
    title: placeTitle(world, ref, lang),
    address: ref.pinned ? d.near(districtName(g.district, lang), ref.pinned.title) : "",
    district: g.district,
    areaLine: areaLine(g.district, lang),
    lat: ref.lat,
    lon: ref.lon,
    // Место из подбора — квадрат 500 м, а не дверь: фронт рисует зону поиска. Адрес и закреплённое место — точные.
    ...(ref.pinned || ref.placeId.startsWith("pt-") ? {} : { searchZoneM: SEARCH_ZONE_M }),
    cellId: ref.cellId,
    score: scored.score,
    verdict: verdictFor(scored.score, cr, format, lang, placeCell.noData === true),
    components: scored.components.map((c) => ({ key: c.key, label: componentLabel(c.key, format, lang), value: roundHalfDown(c.contribution / (c.weight || 1)), source: src(world, sourceKeyFor(c.key), lang) })),
    sections,
    formats: formatScores(world, ref.cellId, placeCell),
    ...(ref.pinned?.measurementId ? { measurement: { measurementId: ref.pinned.measurementId, status: "done" } } : {}),
  };
}

function sourceKeyFor(k: ComponentKey): keyof World["sources"] {
  return ({ resident: "buildings", daytime: "overture", pyatak: "overture", wealth: "egovWage", momentum: "siat2157", competition: "overture" } as const)[k];
}

// ---------- Шорт-лист ----------
export type BuiltShortlist = { places: PlaceTeaser[]; map: MiniMap; relaxed?: { rentMaxUsd: number; extraPlaces: number }; entries: ShortlistEntry[] };

function reasonFor(e: ShortlistEntry, prev: ShortlistEntry | undefined, rentFiltered: boolean, lang: Lang): string {
  const d = PLACE_DICT[lang];
  const [a, b] = e.reasonInputs.topComponents as [ComponentKey, ComponentKey];
  let txt = d.reason.top(componentLabel(a, e.format, lang), displayPct(e, a), componentLabel(b, e.format, lang), displayPct(e, b));
  if (e.reasonInputs.tiedWith && prev) {
    if (e.reasonInputs.tieBrokenBy === "exact") {
      // Две цифры после запятой могут совпасть (72,98 и 72,98) — тогда показываем три.
      const dg = exact(e.scoreExact, lang, 2) === exact(prev.scoreExact, lang, 2) ? 3 : 2;
      txt += " " + d.reason.tie(e.rank - 1, exact(e.scoreExact, lang, dg), exact(prev.scoreExact, lang, dg));
    } else txt += " " + d.reason.tieDaytime(e.rank - 1);
  }
  if (rentFiltered && e.reasonInputs.rentEstimated) txt += " " + d.reason.rentEstimated;
  else if (rentFiltered && !e.reasonInputs.rentKnown) txt += " " + d.reason.rentUnknown;
  return txt;
}

export function buildShortlist(world: World, req: ShortlistRequest, lang: Lang = "ru"): BuiltShortlist | null {
  const base = { format: req.format, districts: req.districts?.length ? req.districts : undefined, near: req.near, limit: 4, ...(req.areaM2 ? { areaM2: req.areaM2 } : {}) };
  const cells = placeCells(world);
  let entries = rankShortlist(cells, { ...base, rentMaxUsd: req.rentMaxUsd });
  let relaxed: BuiltShortlist["relaxed"];
  if (entries.length < 3 && req.rentMaxUsd !== undefined) {
    const before = entries.length;
    entries = rankShortlist(cells, base);
    relaxed = { rentMaxUsd: req.rentMaxUsd, extraPlaces: entries.length - before };
  }
  if (entries.length < 3 && req.near) {
    for (const radiusM of [1500, 3000]) {
      entries = rankShortlist(cells, { ...base, near: { ...req.near, radiusM: Math.max(radiusM, req.near.radiusM) } });
      if (entries.length >= 3) break;
    }
  }
  if (entries.length < 3) return null;
  // Заголовок — канонический для ячейки (cellLandmarks), тот же, что в карточке (QA 20.12, п. 6).
  const places: PlaceTeaser[] = entries.map((e, i) => {
    const ref = resolvePlace(world, placeIdForCell(e.cellId))!;
    return { placeId: ref.placeId, n: i + 1, title: placeTitle(world, ref, lang), score: e.score, reason: reasonFor(e, entries[i - 1], req.rentMaxUsd !== undefined, lang), areaLine: areaLine(world.grid.get(ref.cellId)!.district, lang), lat: ref.lat, lon: ref.lon };
  });
  const lats = places.map((p) => p.lat), lons = places.map((p) => p.lon);
  const map: MiniMap = {
    bbox: [Math.min(...lons) - 0.005, Math.min(...lats) - 0.005, Math.max(...lons) + 0.005, Math.max(...lats) + 0.005],
    pins: places.map((p) => ({ placeId: p.placeId, n: p.n, lat: p.lat, lon: p.lon })),
    cells: entries.map((e) => ({ id: e.cellId, score: e.score })),
  };
  return { places, map, ...(relaxed ? { relaxed } : {}), entries };
}

// ---------- Паспорт арендодателя ----------
export function passportFacts(world: World, lat: number, lon: number, lang: Lang = "ru"): { facts: Fact[]; formats: { format: Format; score: number }[]; cellId: string; areaLine: string } | null {
  const g = cellAt(world, lat, lon);
  if (!g || !world.cellById.has(g.id)) return null;
  const d = PLACE_DICT[lang];
  const s = surroundings(world, lat, lon, "coffee");
  const facts: Fact[] = [];
  if (s.population !== null) facts.push(fact(d.f.residents, s.population, src(world, "dasy", lang), { unit: d.units.people, approx: true, tag: densityTag(world, g.district, s.population, lang) }));
  facts.push(fact(d.f.food, s.food, src(world, "overture", lang)), fact(d.f.atms, s.atms, src(world, "atm", lang)));
  if (s.rent) facts.push(fact(d.f.rentMedian, s.rent.medianUsdM2, src(world, "rent", lang), { unit: d.rentCmp.unit, approx: true, tag: { text: d.tags.approxCoords, tone: "neutral" } }));
  const here = pointCell(world.cells, world.cellById.get(g.id)!, lat, lon, world.pois.within(lat, lon, 1100).map((x) => x.item));
  return { facts, formats: formatScores(world, g.id, here), cellId: g.id, areaLine: areaLine(g.district, lang) };
}

// ---------- Сравнение ----------
export function buildCompare(world: World, ids: string[], format: Format = "coffee", lang: Lang = "ru"): CompareResponse | null {
  const ps = ids.map((id) => buildPlace(world, id, format, lang));
  if (ps.some((p) => !p)) return null;
  const places = ps as PlaceDetail[];
  const d = PLACE_DICT[lang];
  const rows: CompareResponse["rows"] = [
    { key: "score", label: d.scoreLabel, values: places.map((p) => fact(d.scoreLabel, p.score, src(world, "score", lang))) },
    ...places[0]!.components.map((c0) => ({
      key: c0.key, label: c0.label,
      values: places.map((p) => {
        const c = p.components.find((x) => x.key === c0.key)!;
        return fact(c.label, c.value, c.source);
      }),
    })),
  ];
  const scores = places.map((p) => p.score);
  return { rows, bestIndex: scores.indexOf(Math.max(...scores)) };
}
