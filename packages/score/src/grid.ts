import type { ComponentKey, Format, SourceRef } from "@nuqta/contracts";
import { percentileRanks } from "./percentile";
import { COMPONENT_KEYS, type Cell, type ComponentValue } from "./types";
import { FORMAT_AGGLOMERATION, FORMAT_ANCHORS, clusterValue, distanceWeight } from "./weights";

const ASOF = "2026-12-16";
export const COMPONENT_SOURCES: Record<ComponentKey, SourceRef> = {
  resident: { id: "overture-buildings", name: "Overture Maps, buildings (застроенная площадь в 1,5 км)", asOf: ASOF },
  daytime: { id: "overture-places", name: "Overture Maps, places (якоря спроса под формат: офисы, вузы, ТЦ, клиники, вокзалы — до 1 км с весом)", asOf: ASOF },
  pyatak: { id: "overture-places", name: "Overture Maps, places (общепит в ячейке)", asOf: ASOF },
  wealth: { id: "egov-msb-wage", name: "data.egov.uz, ФОТ МСБ по району (2-002-0055)", asOf: "2025" },
  momentum: { id: "siat-2157", name: "SIAT, субъекты торговли и новые МСБ", asOf: "2026" },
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
const M_PER_DEG_LAT = 111_320;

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

/** Сырые значения компонентов из строки грида (формулы docs/03 §4). */
export function rawComponents(r: CsvRow): Record<Exclude<ComponentKey, "competition">, number | null> {
  return {
    resident: num(r.built_area_m2_1500m),
    daytime: n0(r.office_1500m) + 1.5 * n0(r.education_1500m) + n0(r.retail_anchor_1500m) + 0.5 * n0(r.health_1500m) + 0.5 * n0(r.hotel_1500m) + 2 * n0(r.transit_1500m),
    pyatak: num(r.food_all),
    wealth: num(r.avg_monthly_wage_msb_mln),
    momentum: num(r.trade_growth_pct),
  };
}

const UNITS: Record<ComponentKey, string> = {
  resident: "м² застройки в 1,5 км",
  daytime: "индекс дневного потока",
  pyatak: "точек общепита в ячейке",
  wealth: "млн сум/мес (зарплата МСБ района)",
  momentum: "% роста торговых субъектов района",
  competition: "",
};

/**
 * Ячейки из data/grid_500m_tashkent.csv. Пустые ячейки (без score) отбрасываем.
 * precomputed=true: процентили первых пяти компонент берём из s_* колонок; иначе percentileRanks по сырым значениям города.
 * competition — по FORMAT_AGGLOMERATION из competitors (точки Overture в радиусе); без них — запасной счётчик ячейки из CSV.
 */
export function cellsFromGridRows(rows: CsvRow[], opts: { precomputed?: boolean; competitors?: CompetitorCounts; anchors?: AnchorIndex } = {}): Cell[] {
  const live = rows.filter((r) => r.score !== "" && r.s_resident !== "");
  const raws = live.map(rawComponents);
  const computed = Object.fromEntries(
    (["resident", "daytime", "pyatak", "wealth", "momentum"] as const).map((k) => [k, percentileRanks(raws.map((x) => x[k] ?? 0))]),
  ) as Record<string, number[]>;
  const competitors = Object.fromEntries(
    (Object.keys(COMPETITOR_COLUMN) as Format[]).map((f) => {
      const vals = live.map((r) => opts.competitors?.get(r.cell_id!)?.[f] ?? n0(r[COMPETITOR_COLUMN[f].col]));
      return [f, { vals, pct: percentileRanks(vals) }];
    }),
  ) as Record<Format, { vals: number[]; pct: number[] }>;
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
        const pct = opts.precomputed ? n0(r[`s_${k}`]) : computed[k]![i]!;
        const v: ComponentValue = { percentile: pct, raw: raws[i]![k], rawUnit: UNITS[k], source: COMPONENT_SOURCES[k] };
        return [k, v];
      }),
    ) as Record<Exclude<ComponentKey, "competition">, ComponentValue>;
    const byFormat = Object.fromEntries(
      (Object.keys(COMPETITOR_COLUMN) as Format[]).map((f) => {
        const a = FORMAT_AGGLOMERATION[f];
        const c = competitors[f].vals[i]!;
        const value = a.kind === "cluster" ? 100 * clusterValue(c, a.nSat) : 100 - competitors[f].pct[i]!;
        const unit = opts.competitors ? a.unit : COMPETITOR_COLUMN[f].unit;
        const comp: ComponentValue = { percentile: Math.round(value * 1e6) / 1e6, raw: c, rawUnit: unit, source: COMPONENT_SOURCES.competition, kind: a.kind };
        const daytime: ComponentValue = anchors
          ? { percentile: anchors[f].pct[i]!, raw: anchors[f].vals[i]!, rawUnit: FORMAT_ANCHORS[f].unit, source: COMPONENT_SOURCES.daytime }
          : base.daytime;
        return [f, { ...base, daytime, competition: comp } as Record<ComponentKey, ComponentValue>];
      }),
    ) as Record<Format, Record<ComponentKey, ComponentValue>>;
    return { id: r.cell_id!, district: r.district!, lat: Number(r.lat), lon: Number(r.lon), components: byFormat };
  });
}

export function cellsFromGridCsv(text: string, opts: { precomputed?: boolean; competitors?: CompetitorCounts; anchors?: AnchorIndex } = {}): Cell[] {
  return cellsFromGridRows(parseCsv(text), opts);
}

export { COMPONENT_KEYS };

/** Процентиль значения v среди values (как percentileRanks: строго меньше + половина равных). */
export function percentileOf(values: readonly number[], v: number): number {
  if (values.length === 0) return 0;
  let below = 0, equal = 0;
  for (const x of values) {
    if (x < v) below += 1;
    else if (x === v) equal += 1;
  }
  return Math.round(((below + Math.max(equal - 1, 0) / 2) / Math.max(values.length - 1, 1)) * 100);
}

/**
 * Оценка для точной точки (адрес из геокодера), а не для центра квадрата 500 м.
 * Конкуренты и якоря спроса пересчитываются от самой точки и ставятся в процентиль по всем ячейкам города;
 * жители, общепит, доходы и динамика района остаются от квадрата, где стоит точка (данные есть только по сетке).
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
  const components = Object.fromEntries(
    (Object.keys(base.components) as Format[]).map((f) => {
      const b = base.components[f];
      const a = FORMAT_AGGLOMERATION[f];
      const c = comp[f];
      const compPct = a.kind === "cluster"
        ? 100 * clusterValue(c, a.nSat)
        : 100 - percentileOf(cells.map((x) => x.components[f].competition.raw ?? 0), c);
      const dayPct = percentileOf(cells.map((x) => x.components[f].daytime.raw ?? 0), anch[f]);
      return [f, {
        ...b,
        competition: { ...b.competition, raw: c, percentile: Math.round(compPct * 1e6) / 1e6 },
        daytime: { ...b.daytime, raw: anch[f], percentile: dayPct },
      }];
    }),
  ) as Cell["components"];
  return { ...base, id: base.id, lat, lon, components };
}
