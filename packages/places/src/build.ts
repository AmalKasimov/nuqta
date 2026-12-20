// Place-билдер: шорт-лист, карточка места и факты паспорта для любой ячейки/точки, любого формата, ru/uz.
// Каждое число — Fact с источником. Тексты — шаблоны из i18n.ts по числам (без LLM).
import type {
  CompareResponse, ComponentKey, Fact, FactTag, Format, Lang, MiniMap, PlaceDetail, PlaceTeaser, ShortlistRequest, SourceRef,
} from "@nuqta/contracts";
import { FORMAT_AGGLOMERATION, FORMAT_ANCHORS, distanceWeight, pointCell, roundHalfDown, scoreCell, shortlist as rankShortlist, statsMissing, type Cell, type ScoredCell, type ShortlistEntry } from "@nuqta/score";
import { scoreBand } from "./band";
import { ANCHOR_GROUP, PLACE_DICT, districtName, type AnchorGroup } from "./i18n";
import { compareRent, type RentComparison } from "./rent";
import { COMPETITOR_CATS, FOOD_CATS, cellAt, populationInRadius, rentNear, type GridRow, type Poi, type World } from "./world";

export const FACT_RADIUS_M = 500;
export const NEAR_COMPETITOR_M = 300;
/** Полуширина квадрата сетки 500 м ≈ радиус зоны поиска вокруг центра. */
export const SEARCH_ZONE_M = 250;
const FORMATS: Format[] = ["coffee", "lavash", "pharmacy", "minimarket"];

/** Именованные точки демо: адрес не центр ячейки, а конкретная дверь. */
export const PINNED: Record<string, { cellId: string; lat: number; lon: number; title: string; measurementId?: string }> = {
  // Демо-паспорт арендодателя (packages/fixtures/data/passport-katortol-12.json); та же ячейка, что у EVOS — EVOS ниже, он и остаётся местом ячейки.
  "katortol-12": { cellId: "C01395", lat: 41.27941, lon: 69.19804, title: "Катортол, 12", measurementId: "ms-demo-katortol-7d" },
  "evos-chilanzar": { cellId: "C01395", lat: 41.27941, lon: 69.19804, title: "EVOS Chilanzar", measurementId: "ms-demo-evos-7d" },
};
const PINNED_BY_CELL = new Map(Object.entries(PINNED).map(([id, p]) => [p.cellId, id]));

export type PlaceRef = { placeId: string; cellId: string; lat: number; lon: number; pinned?: (typeof PINNED)[string] };

/** placeId: «evos-chilanzar» | «cell-C01331» | «pt-41.27941_69.19804» (адрес по геокодеру). */
export function resolvePlace(world: World, placeId: string): PlaceRef | null {
  const pin = PINNED[placeId];
  if (pin) return { placeId, cellId: pin.cellId, lat: pin.lat, lon: pin.lon, pinned: pin };
  const cell = /^cell-(C\d+)$/.exec(placeId)?.[1];
  if (cell) {
    const pinnedId = PINNED_BY_CELL.get(cell);
    if (pinnedId) return resolvePlace(world, pinnedId);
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
export const placeIdForCell = (cellId: string) => PINNED_BY_CELL.get(cellId) ?? `cell-${cellId}`;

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
const clean = (s: string) => s.replace(/^["'«]+|["'»]+$/g, "").replace(/""/g, "\"").replace(/\s+/g, " ").trim();

/** Ориентир для заголовка: сначала уверенные известные места в 300 м; нет — любые уверенные точки в 500 м (чтобы два места не назывались одинаково «центр квартала»). */
export function landmark(world: World, lat: number, lon: number, exclude: ReadonlySet<string> = new Set()): string | null {
  const pick = (radiusM: number, minConf: number, rankOf: (cat: string) => number | undefined) => {
    let best: { name: string; s: number } | null = null;
    for (const { item, d } of world.pois.within(lat, lon, radiusM)) {
      const rank = rankOf(item.cat);
      const name = clean(item.name);
      if (!rank || item.conf < minConf || name.length < 3 || name.length > 36 || exclude.has(name) || /^\d/.test(name)) continue;
      const s = rank - d / 100;
      if (!best || s > best.s) best = { name, s };
    }
    return best?.name ?? null;
  };
  return pick(300, 0.7, (c) => LANDMARK_RANK[c]) ?? pick(500, 0.6, (c) => LANDMARK_RANK[c] ?? 1);
}

export function placeTitle(world: World, ref: PlaceRef, lang: Lang, exclude: ReadonlySet<string> = new Set()): string {
  if (ref.pinned) return ref.pinned.title;
  const d = PLACE_DICT[lang];
  const district = districtName(world.grid.get(ref.cellId)!.district, lang);
  const lm = landmark(world, ref.lat, ref.lon, exclude);
  return lm ? d.near(district, lm) : d.quarter(district);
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
    .slice(0, 5)
    .map((x) => ({ name: x.name, distanceM: Math.round(x.p.d), group: ANCHOR_GROUP[x.p.item.cat] ?? ("other" as AnchorGroup) }));
  return {
    population: populationInRadius(world, lat, lon, FACT_RADIUS_M),
    food: pois.filter((p) => FOOD_CATS.has(p.item.cat)).length,
    atms: world.atms.within(lat, lon, FACT_RADIUS_M).length,
    cameras: world.cameras.within(lat, lon, FACT_RADIUS_M).length,
    competitors300: comp.filter((p) => p.d <= NEAR_COMPETITOR_M).length,
    competitors500: comp.length,
    competitorList: comp.slice(0, 5).map(({ item, d }: { item: Poi; d: number }) => ({ name: clean(item.name), distanceM: Math.round(d), category: item.cat })),
    rent: rentNear(world, lat, lon),
    competitorsRing: ringComp,
    anchors: { total: anchorPois.length, byGroup, list: anchorList },
  };
}

/** PATCH-01: метка и риск по типу формата — из тех же чисел, что компонента оценки (аудит 20.12, п. 13):
 * weighted — взвешенное по расстоянию число соседей того же формата (raw компоненты competition), rivalCrowdPct — 100 − компонента.
 * cluster: > nSat — насыщен, ≥ nSat/2 — кластер есть, иначе слабый; rival: 0 — нет конкурентов, «много» по перцентилю города. */
export type CompetitionRead = { weighted: number; n: number; tag: FactTag; risky: boolean };
export function competitionRead(format: Format, weighted: number, rivalCrowdPct: number, lang: Lang): CompetitionRead {
  const t = PLACE_DICT[lang].tags;
  const a = FORMAT_AGGLOMERATION[format];
  const n = Math.round(weighted);
  if (a.kind === "cluster") {
    const tag: FactTag = weighted > a.nSat ? { text: t.clusterSaturated, tone: "bad" } : weighted * 2 >= a.nSat ? { text: t.clusterGood, tone: "good" } : { text: t.clusterWeak(weighted), tone: "neutral" };
    return { weighted, n, tag, risky: weighted > 1.5 * a.nSat };
  }
  const tag: FactTag = weighted === 0 ? { text: t.noCompetitors, tone: "good" } : rivalCrowdPct >= 70 ? { text: t.shareDemand, tone: "bad" } : { text: t.fewCompetitors, tone: "good" };
  return { weighted, n, tag, risky: rivalCrowdPct >= 85 && weighted >= 3 };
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

export function verdictFor(score: number, read: Pick<CompetitionRead, "n" | "risky">, format: Format, lang: Lang): string {
  const v = PLACE_DICT[lang].verdict;
  if (read.risky) return v.risky(format, read.n);
  return v[scoreBand(score)](format);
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

/** Ячейки для шорт-листа: закреплённые места (EVOS) — от своей двери, как в карточке. */
const placeCellsCache = new WeakMap<World, Cell[]>();
export function placeCells(world: World): Cell[] {
  let cs = placeCellsCache.get(world);
  if (!cs) {
    cs = world.cells.map((c) => {
      const pinnedId = PINNED_BY_CELL.get(c.id);
      return pinnedId ? { ...cellFor(world, resolvePlace(world, pinnedId)!), rentUsdM2: c.rentUsdM2 ?? null } : c;
    });
    placeCellsCache.set(world, cs);
  }
  return cs;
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
  const rivalCrowdPct = 100 - displayPct(scored, "competition");
  const weighted = comp(scored, "competition").raw ?? 0;
  const cr = competitionRead(format, weighted, rivalCrowdPct, lang);
  const n = (v: string | undefined) => Number(v ?? 0);

  const people: Fact[] = [];
  if (s.population !== null) people.push(fact(d.f.residents, s.population, src(world, "dasy", lang), { unit: d.units.people, approx: true, tag: densityTag(world, g.district, s.population, lang) }));
  if (pop?.women != null) people.push(fact(d.f.women, Math.round(pop.women * 1000) / 10, src(world, "meta", lang), { unit: d.units.pct, approx: true }));
  if (pop?.youth != null) people.push(fact(d.f.youth, Math.round(pop.youth * 1000) / 10, src(world, "meta", lang), { unit: d.units.pct, approx: true }));
  people.push(fact(d.f.buildings, n(r.buildings), src(world, "buildings", lang)), fact(d.f.apartments, n(r.apartment_blocks), src(world, "buildings", lang)));

  // «Пятак»: факт = сырое значение компоненты оценки (общепит в 500 м от той же точки), метка — по её процентилю.
  const pyatakPct = displayPct(scored, "pyatak");
  const foodN = comp(scored, "pyatak").raw ?? s.food;
  const isCluster = FORMAT_AGGLOMERATION[format].kind === "cluster";
  const nearby: Fact[] = [
    fact(d.f.food, foodN, src(world, "overture", lang), { tag: pyatakPct >= 70 ? { text: d.tags.strongCluster, tone: "good" } : pyatakPct <= 30 ? { text: d.tags.weakCluster, tone: "bad" } : undefined }),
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
  const rentFacts: Fact[] = s.rent
    ? [
      ...(badgeHasNear ? [] : [fact(d.f.rentMedian, s.rent.medianUsdM2, src(world, "rent", lang), { unit: d.rentCmp.unit, approx: true, tag: { text: d.tags.approxCoords, tone: "neutral" } })]),
      fact(d.f.rentListings, s.rent.n, src(world, "rent", lang)),
    ]
    : [fact(d.f.rentUnknown, "—", src(world, "rent", lang))];
  rentFacts.push(...cmp);
  sections.push({ key: "rent", title: d.sections.rent, facts: rentFacts, ...(listings.length ? { list: listings } : {}) });

  return {
    placeId: ref.placeId,
    title: placeTitle(world, ref, lang),
    address: ref.pinned ? d.near(districtName(g.district, lang), ref.pinned.title) : "",
    district: g.district,
    areaLine: d.areaLine(districtName(g.district, lang)),
    lat: ref.lat,
    lon: ref.lon,
    // Место из подбора — квадрат 500 м, а не дверь: фронт рисует зону поиска. Адрес и закреплённое место — точные.
    ...(ref.pinned || ref.placeId.startsWith("pt-") ? {} : { searchZoneM: SEARCH_ZONE_M }),
    cellId: ref.cellId,
    score: scored.score,
    verdict: verdictFor(scored.score, cr, format, lang),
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
  if (rentFiltered && !e.reasonInputs.rentKnown) txt += " " + d.reason.rentUnknown;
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
  const used = new Set<string>();
  const places: PlaceTeaser[] = entries.map((e, i) => {
    const ref = resolvePlace(world, placeIdForCell(e.cellId))!;
    const title = placeTitle(world, ref, lang, used);
    const lm = landmark(world, ref.lat, ref.lon, used);
    if (lm) used.add(lm);
    return { placeId: ref.placeId, n: i + 1, title, score: e.score, reason: reasonFor(e, entries[i - 1], req.rentMaxUsd !== undefined && !relaxed, lang), areaLine: PLACE_DICT[lang].areaLine(districtName(world.grid.get(ref.cellId)!.district, lang)), lat: ref.lat, lon: ref.lon };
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
  return { facts, formats: formatScores(world, g.id, here), cellId: g.id, areaLine: d.areaLine(districtName(g.district, lang)) };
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
