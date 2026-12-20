import type { ComponentKey, Format, SourceRef } from "@nuqta/contracts";
import { percentileRanks } from "./percentile";
import { COMPONENT_KEYS, type Cell, type ComponentValue } from "./types";
import { FOOD_CATS, FORMAT_AGGLOMERATION, FORMAT_ANCHORS, PYATAK_RADIUS_M, clusterValue, distanceWeight } from "./weights";

/** Релиз Overture Maps (places, buildings), из которого собраны точки и застройка. */
const ASOF = "2026-12-16";
/** Дата последнего пересчёта оценки (аудит 20.12: одна база процентилей, пятак по точкам, динамика = показанный рост). */
export const SCORE_AS_OF = "2026-12-20";
export const COMPONENT_SOURCES: Record<ComponentKey, SourceRef> = {
  resident: { id: "nuqta-dasymetric", name: "Дасиметрия Nuqta: жители в 1,5 км (SIAT 246 × жилые здания Overture)", asOf: "2026-12-20" },
  daytime: { id: "overture-places", name: "Overture Maps, places (якоря спроса под формат: офисы, вузы, ТЦ, клиники, вокзалы — до 1 км с весом)", asOf: ASOF },
  pyatak: { id: "overture-places", name: "Overture Maps, places (общепит в 500 м)", asOf: ASOF },
  wealth: { id: "egov-msb-wage", name: "data.egov.uz, ФОТ МСБ по району (2-002-0055)", asOf: "2025" },
  momentum: { id: "siat-2157", name: "SIAT 2157, рост числа торговых субъектов района за год", asOf: "2026" },
  competition: { id: "overture-places", name: "Overture Maps, places (тот же формат: кластер в 500 м или конкуренты в 300 м)", asOf: ASOF },
};

/** Запасной счётчик из CSV (в ячейке), если точек Overture не передали. pharmacy/minimarket — прокси (отдельных категорий в CSV нет). */
export const COMPETITOR_COLUMN: Record<Format, { col: string; unit: string }> = {
  coffee: { col: "coffee_cafe", unit: "кафе и кофеен в ячейке" },
  lavash: { col: "fast_food", unit: "фастфуд-точек в ячейке" },
  pharmacy: { col: "health", unit: "медицинских точек в ячейке (прокси аптек)" },
  minimarket: { col: "retail_anchor", unit: "торговых точек в ячейке (прокси минимаркетов)" },
};

export type CsvRow = Record<string, string>;

/** Взвешенное число точек того же формата вокруг центра каждой ячейки (PATCH-01 + соседние квадраты, 20.12). */
export type CompetitorCounts = Map<string, Record<Format, number>>;
/** Индекс якорей спроса формата вокруг центра ячейки (FORMAT_ANCHORS). */
export type AnchorIndex = Map<string, Record<Format, number>>;
/** Общепит (FOOD_CATS) в радиусе PYATAK_RADIUS_M от центра ячейки, без веса — тот же счёт, что факт «Общепит в 500 м». */
export type FoodCounts = Map<string, number>;
const M_PER_DEG_LAT = 111_320;

/** Число точек в радиусе r (м). Расстояние — как distanceM в @nuqta/places (широта посередине), чтобы счёт совпадал с фактом карточки. */
export function countWithin(lat: number, lon: number, pois: readonly { lat: number; lon: number }[], r: number): number {
  const dLat = r / M_PER_DEG_LAT;
  let n = 0;
  for (const p of pois) {
    if (Math.abs(p.lat - lat) > dLat) continue;
    const kx = M_PER_DEG_LAT * Math.cos(((lat + p.lat) / 2) * (Math.PI / 180));
    if (Math.hypot((p.lon - lon) * kx, (p.lat - lat) * M_PER_DEG_LAT) <= r) n += 1;
  }
  return n;
}

export function foodCounts(centers: readonly { id: string; lat: number; lon: number }[], pois: readonly { lat: number; lon: number; cat: string }[]): FoodCounts {
  const food = pois.filter((p) => FOOD_CATS.has(p.cat));
  return new Map(centers.map((c) => [c.id, countWithin(c.lat, c.lon, food, PYATAK_RADIUS_M)]));
}

/** Σ вес(категория) × distanceWeight по точкам вокруг каждого центра. */
function weightedAround(
  centers: readonly { id: string; lat: number; lon: number }[],
  pois: readonly { lat: number; lon: number; cat: string }[],
  spec: (f: Format) => { radiusM: number; ringM: number; weight: (cat: string) => number },
): Map<string, Record<Format, number>> {
  const formats = Object.keys(FORMAT_AGGLOMERATION) as Format[];
  const byFormat = {} as Record<Format, { lat: number; lon: number; w: number }[]>;
  for (const f of formats) {
    const sp = spec(f);
    byFormat[f] = pois.map((p) => ({ lat: p.lat, lon: p.lon, w: sp.weight(p.cat) })).filter((p) => p.w > 0);
  }
  const out = new Map<string, Record<Format, number>>();
  for (const c of centers) {
    const kx = M_PER_DEG_LAT * Math.cos(c.lat * (Math.PI / 180));
    out.set(c.id, Object.fromEntries(formats.map((f) => {
      const { radiusM, ringM } = spec(f);
      const dLat = ringM / M_PER_DEG_LAT, dLon = ringM / kx;
      let n = 0;
      for (const p of byFormat[f]) {
        if (Math.abs(p.lat - c.lat) > dLat || Math.abs(p.lon - c.lon) > dLon) continue;
        n += p.w * distanceWeight(Math.hypot((p.lon - c.lon) * kx, (p.lat - c.lat) * M_PER_DEG_LAT), radiusM, ringM);
      }
      return [f, Math.round(n * 100) / 100];
    })) as Record<Format, number>);
  }
  return out;
}

export function competitorCounts(
  centers: readonly { id: string; lat: number; lon: number }[],
  pois: readonly { lat: number; lon: number; cat: string }[],
): CompetitorCounts {
  return weightedAround(centers, pois, (f) => {
    const a = FORMAT_AGGLOMERATION[f];
    const cats = new Set(a.cats);
    return { radiusM: a.radiusM, ringM: a.ringM, weight: (cat) => (cats.has(cat) ? 1 : 0) };
  });
}

export function anchorIndex(
  centers: readonly { id: string; lat: number; lon: number }[],
  pois: readonly { lat: number; lon: number; cat: string }[],
): AnchorIndex {
  return weightedAround(centers, pois, (f) => {
    const a = FORMAT_ANCHORS[f];
    return { radiusM: a.radiusM, ringM: a.ringM, weight: (cat) => a.cats[cat] ?? 0 };
  });
}

export function parseCsv(text: string): CsvRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const split = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines[0] ?? "");
  return lines.slice(1).map((l) => {
    const v = split(l);
    return Object.fromEntries(head.map((h, i) => [h, v[i] ?? ""]));
  });
}

const num = (s: string | undefined): number | null => (s === undefined || s === "" || Number.isNaN(Number(s)) ? null : Number(s));
const n0 = (s: string | undefined): number => num(s) ?? 0;

/** Статистики района нет (Yangi Toshkent: в SIAT/egov района ещё нет): build.py подставлял медиану — её не показываем и не ранжируем (аудит 20.12, п. 14). */
export const statsMissing = (r: CsvRow): boolean => r.stats_missing === "True" || r.stats_missing === "true";

/** Процентиль компоненты без данных: нейтральная середина, ни плюс, ни минус. */
export const NEUTRAL_PERCENTILE = 50;

/** Сырые значения компонентов из строки грида (формулы docs/03 §4). food — общепит в 500 м по точкам (foodCounts); без него — food_all ячейки из CSV.
 * momentum — ровно то число, что в карточке («Рост торговых субъектов за год», %): ранжируем то, что показываем (аудит 20.12, п. 11). */
export function rawComponents(r: CsvRow, food?: number, residents?: number | null): Record<Exclude<ComponentKey, "competition">, number | null> {
  const missing = statsMissing(r);
  return {
    // Жители в 1,5 км — дасиметрия только по жилью (cell_population.csv), тот же источник, что факт «Жители в 500 м» (QA 20.12, п. 1).
    // Без карты населения (чистые тесты пакета) — застроенная площадь из CSV.
    resident: residents !== undefined ? residents : num(r.built_area_m2_1500m),
    daytime: n0(r.office_1500m) + 1.5 * n0(r.education_1500m) + n0(r.retail_anchor_1500m) + 0.5 * n0(r.health_1500m) + 0.5 * n0(r.hotel_1500m) + 2 * n0(r.transit_1500m),
    pyatak: food ?? num(r.food_all),
    wealth: missing ? null : num(r.avg_monthly_wage_msb_mln),
    momentum: missing ? null : num(r.trade_growth_pct),
  };
}

/** percentileRanks по известным значениям; null → NEUTRAL_PERCENTILE (данных нет — компонента нейтральна). */
export function percentileRanksOrNeutral(values: readonly (number | null)[]): number[] {
  const known = values.flatMap((v, i) => (v === null ? [] : [[v, i] as const]));
  const pct = percentileRanks(known.map(([v]) => v));
  const out = values.map(() => NEUTRAL_PERCENTILE);
  known.forEach(([, i], k) => { out[i] = pct[k]!; });
  return out;
}

const UNITS: Record<ComponentKey, string> = {
  resident: "жителей в 1,5 км",
  daytime: "индекс дневного потока",
  pyatak: "точек общепита в 500 м",
  wealth: "млн сум/мес (зарплата МСБ района)",
  momentum: "% роста торговых субъектов района",
  competition: "",
};

/**
 * Ячейки из data/grid_500m_tashkent.csv. Пустые ячейки (без score) отбрасываем.
 * Все компоненты — процентили по одной базе: живые ячейки (аудит 20.12, п. 10). Колонки s_* из build.py (база — все 2 522
 * ячейки, вместе с полями и путями) не используются. Нет данных (null) — нейтральные 50.
 * competition — по FORMAT_AGGLOMERATION из competitors (точки Overture в радиусе); без них — запасной счётчик ячейки из CSV.
 * foods — общепит в 500 м по точкам (тот же счёт, что факт карточки); без них — food_all ячейки.
 */
export type GridOpts = {
  competitors?: CompetitorCounts; anchors?: AnchorIndex; foods?: FoodCounts;
  /** Жители в 1,5 км по ячейке (null — население неизвестно). Нет карты — застроенная площадь из CSV. */
  residents?: ReadonlyMap<string, number | null>;
  /** Точек любых категорий в 500 м (poiCoverage) и доли форматов (formatShares): где покрытие тонкое, конкуренция неизвестна. */
  coverage?: ReadonlyMap<string, number>;
  shares?: Record<Format, number>;
};
export function cellsFromGridRows(rows: CsvRow[], opts: GridOpts = {}): Cell[] {
  const live = rows.filter((r) => r.score !== "" && r.s_resident !== "");
  const raws = live.map((r) => rawComponents(r, opts.foods?.get(r.cell_id!), opts.residents ? (opts.residents.get(r.cell_id!) ?? null) : undefined));
  const cov = live.map((r) => opts.coverage?.get(r.cell_id!));
  const computed = Object.fromEntries(
    (["resident", "daytime", "pyatak", "wealth", "momentum"] as const).map((k) => [k, percentileRanksOrNeutral(raws.map((x) => x[k]))]),
  ) as Record<string, number[]>;
  const competitors = Object.fromEntries(
    (Object.keys(COMPETITOR_COLUMN) as Format[]).map((f) => {
      const vals = live.map((r) => opts.competitors?.get(r.cell_id!)?.[f] ?? n0(r[COMPETITOR_COLUMN[f].col]));
      const minCov = opts.shares ? minCoverage(opts.shares[f]) : 0;
      const known = cov.map((c) => c === undefined || c >= minCov);
      const knownSorted = vals.filter((_, i) => known[i]).sort((a, b) => a - b);
      return [f, { vals, known, minCov, knownSorted }];
    }),
  ) as Record<Format, { vals: number[]; known: boolean[]; minCov: number; knownSorted: number[] }>;
  // Дневной поток под формат: якоря спроса (FORMAT_ANCHORS). Без точек Overture — общий индекс из CSV.
  const anchors = opts.anchors
    ? (Object.fromEntries((Object.keys(FORMAT_ANCHORS) as Format[]).map((f) => {
      const vals = live.map((r) => opts.anchors!.get(r.cell_id!)?.[f] ?? 0);
      return [f, { vals, pct: percentileRanks(vals) }];
    })) as Record<Format, { vals: number[]; pct: number[] }>)
    : null;

  return live.map((r, i) => {
    const base = Object.fromEntries(
      (["resident", "daytime", "pyatak", "wealth", "momentum"] as const).map((k) => {
        const v: ComponentValue = { percentile: computed[k]![i]!, raw: raws[i]![k], rawUnit: k === "pyatak" && !opts.foods ? "точек общепита в ячейке" : UNITS[k], source: COMPONENT_SOURCES[k] };
        return [k, v];
      }),
    ) as Record<Exclude<ComponentKey, "competition">, ComponentValue>;
    const byFormat = Object.fromEntries(
      (Object.keys(COMPETITOR_COLUMN) as Format[]).map((f) => {
        const a = FORMAT_AGGLOMERATION[f];
        const cf = competitors[f];
        const c = cf.vals[i]!;
        const known = cf.known[i]!;
        // Конкуренты: мало точек вокруг — «конкурентов нет» ничего не значит, компонента нейтральна (QA 20.12, п. 2).
        const value = !known ? NEUTRAL_PERCENTILE : a.kind === "cluster" ? 100 * clusterValue(c, a.nSat) : rivalValue(cf.knownSorted, c, 1);
        const unit = opts.competitors ? a.unit : COMPETITOR_COLUMN[f].unit;
        const comp: ComponentValue = { percentile: Math.round(value * 1e6) / 1e6, raw: c, rawUnit: unit, source: COMPONENT_SOURCES.competition, kind: a.kind, known, minCoverage: cf.minCov };
        const daytime: ComponentValue = anchors
          ? { percentile: anchors[f].pct[i]!, raw: anchors[f].vals[i]!, rawUnit: FORMAT_ANCHORS[f].unit, source: COMPONENT_SOURCES.daytime }
          : base.daytime;
        return [f, { ...base, daytime, competition: comp } as Record<ComponentKey, ComponentValue>];
      }),
    ) as Record<Format, Record<ComponentKey, ComponentValue>>;
    const coverage = cov[i];
    return {
      id: r.cell_id!, district: r.district!, lat: Number(r.lat), lon: Number(r.lon), components: byFormat,
      ...(coverage !== undefined ? { poiCount500: coverage, ...(raws[i]!.resident === null && coverage === 0 ? { noData: true } : {}) } : {}),
    };
  });
}

export function cellsFromGridCsv(text: string, opts: GridOpts = {}): Cell[] {
  return cellsFromGridRows(parseCsv(text), opts);
}

export { COMPONENT_KEYS };

/** Процентиль новой точки v среди остальных значений `others` (сама точка в others не входит) — та же шкала, что percentileRanks
 * по набору others ∪ {v}: строго меньше + половина равных, делённое на |others|. Всегда 0–100; v, равное значению
 * своей ячейки, получает ровно её процентиль, если others — все ячейки, кроме неё. */
export function percentileOf(others: readonly number[], v: number): number {
  if (others.length === 0) return NEUTRAL_PERCENTILE;
  let below = 0, equal = 0;
  for (const x of others) {
    if (x < v) below += 1;
    else if (x === v) equal += 1;
  }
  return Math.round(((below + equal / 2) / others.length) * 100);
}

/**
 * Оценка для точной точки (адрес из геокодера), а не для центра квадрата 500 м.
 * Конкуренты, якоря спроса и общепит в 500 м пересчитываются от самой точки и ставятся в процентиль по остальным живым ячейкам города;
 * жители, доходы и динамика района остаются от квадрата, где стоит точка (данные есть только по сетке).
 */
export function pointCell(
  cells: readonly Cell[],
  base: Cell,
  lat: number,
  lon: number,
  pois: readonly { lat: number; lon: number; cat: string }[],
): Cell {
  const center = [{ id: "pt", lat, lon }];
  const comp = competitorCounts(center, pois).get("pt")!;
  const anch = anchorIndex(center, pois).get("pt")!;
  const food = foodCounts(center, pois).get("pt")!;
  const others = cells.filter((x) => x.id !== base.id);
  const coverage = countWithin(lat, lon, pois, COVERAGE_RADIUS_M);
  const anyFormat = Object.keys(base.components)[0] as Format;
  const pyatak = { ...base.components[anyFormat].pyatak, raw: food, percentile: percentileOf(others.map((x) => x.components[anyFormat].pyatak.raw ?? 0), food) };
  const components = Object.fromEntries(
    (Object.keys(base.components) as Format[]).map((f) => {
      const b = base.components[f];
      const a = FORMAT_AGGLOMERATION[f];
      const c = comp[f];
      const known = coverage >= (b.competition.minCoverage ?? 0);
      const knownOthers = others.filter((x) => x.components[f].competition.known !== false).map((x) => x.components[f].competition.raw ?? 0).sort((p, q) => p - q);
      const compPct = !known ? NEUTRAL_PERCENTILE
        : a.kind === "cluster" ? 100 * clusterValue(c, a.nSat)
        : rivalValue(knownOthers, c, 0);
      const dayPct = percentileOf(others.map((x) => x.components[f].daytime.raw ?? 0), anch[f]);
      return [f, {
        ...b,
        competition: { ...b.competition, raw: c, percentile: Math.round(compPct * 1e6) / 1e6, known },
        daytime: { ...b.daytime, raw: anch[f], percentile: dayPct },
        pyatak,
      }];
    }),
  ) as Cell["components"];
  const noData = base.components[anyFormat].resident.raw === null && coverage === 0;
  const { noData: _n, ...rest } = base;
  return { ...rest, id: base.id, lat, lon, components, poiCount500: coverage, ...(noData ? { noData: true } : {}) };
}

/** Радиус покрытия данными: точки любых категорий в 500 м — тот же круг, что факты карточки. */
export const COVERAGE_RADIUS_M = 500;
/** Покрытие достаточно, если при средней доле формата в Overture тут ожидается хотя бы столько точек формата. */
export const MIN_EXPECTED_COMPETITORS = 1;

/** Доля точек формата (FORMAT_AGGLOMERATION.cats) среди всех точек Overture. */
export function formatShares(pois: readonly { cat: string }[]): Record<Format, number> {
  const formats = Object.keys(FORMAT_AGGLOMERATION) as Format[];
  return Object.fromEntries(formats.map((f) => {
    const cats = new Set(FORMAT_AGGLOMERATION[f].cats);
    return [f, pois.length ? pois.filter((p) => cats.has(p.cat)).length / pois.length : 0];
  })) as Record<Format, number>;
}

/** Сколько точек любых категорий в 500 м нужно, чтобы ждать ≥ MIN_EXPECTED_COMPETITORS точек формата. */
export function minCoverage(share: number): number {
  return share > 0 ? Math.ceil(MIN_EXPECTED_COMPETITORS / share) : Number.POSITIVE_INFINITY;
}

export function poiCoverage(centers: readonly { id: string; lat: number; lon: number }[], pois: readonly { lat: number; lon: number }[]): Map<string, number> {
  return new Map(centers.map((c) => [c.id, countWithin(c.lat, c.lon, pois, COVERAGE_RADIUS_M)]));
}

/** rival: 100 × доля других мест (с известной конкуренцией), где конкурентов не меньше. Нет конкурентов при хорошем покрытии — 100;
 * равные значения не делят ранг пополам (QA 20.12, п. 2: 736 ячеек с нулём получали 77). sortedKnown — значения по возрастанию,
 * selfIncluded = 1, если значение самого места в них есть. */
export function rivalValue(sortedKnown: readonly number[], c: number, selfIncluded: 0 | 1): number {
  const n = sortedKnown.length - selfIncluded;
  if (n <= 0) return NEUTRAL_PERCENTILE;
  let lo = 0, hi = sortedKnown.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (sortedKnown[m]! < c) lo = m + 1;
    else hi = m;
  }
  return 100 * (1 - lo / n);
}
