// «Мир» place-билдера: грид, районы, точки (POI, банкоматы, камеры, аренда) и население ячеек — в памяти, с пространственным индексом.
import type { Format, SourceRef } from "@nuqta/contracts";
import { nearRent, type RentMarket, type RentRow, type RentSnapshot, type RentSnapshotListing } from "./rent";
import { SCORE_AS_OF, FOOD_CATS as SCORE_FOOD_CATS, FORMAT_AGGLOMERATION, anchorIndex, cellsFromGridRows, competitorCounts, foodCounts, formatShares, poiCoverage, type Cell, type CsvRow } from "@nuqta/score";
import { cleanPois, type CleanStats } from "./poiclean";
import { RENT_DISTRICT_MIN_N } from "./rent";

/** Формат data/raw/derived/points.json (scripts/ingest/derive.ts). */
export type DerivedPoints = {
  asOf: Record<"overture" | "atms" | "cameras" | "rent", string>;
  pois: [number, number, string, string, number][];
  atms: [number, number][];
  cameras: [number, number][];
  rent: RentRow[];
  droppedPiledPois?: { pois: number; coords: number; min: number };
};
export type CellPopulation = { population: number; women: number | null; youth: number | null };
export type WorldInput = { gridRows: CsvRow[]; districtRows: CsvRow[]; points: DerivedPoints; cellPopulation: Map<string, CellPopulation>; rentSnapshot?: RentSnapshot };

export type Poi = { lat: number; lon: number; cat: string; name: string; conf: number };

const M_PER_DEG_LAT = 111_320;
export function distanceM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const kx = M_PER_DEG_LAT * Math.cos(((aLat + bLat) / 2) * (Math.PI / 180));
  return Math.hypot((bLon - aLon) * kx, (bLat - aLat) * M_PER_DEG_LAT);
}

/** Бакеты ~550 м: запрос радиуса r перебирает соседние бакеты. */
export class PointIndex<T extends { lat: number; lon: number }> {
  private static STEP = 0.005;
  private buckets = new Map<string, T[]>();
  constructor(items: readonly T[]) {
    for (const it of items) {
      const k = this.key(Math.floor(it.lat / PointIndex.STEP), Math.floor(it.lon / PointIndex.STEP));
      const b = this.buckets.get(k);
      if (b) b.push(it);
      else this.buckets.set(k, [it]);
    }
  }
  private key(i: number, j: number) {
    return `${i}:${j}`;
  }
  /** Точки в радиусе с расстоянием, по возрастанию расстояния. */
  within(lat: number, lon: number, radiusM: number): { item: T; d: number }[] {
    const span = Math.ceil(radiusM / 400) + 1;
    const i0 = Math.floor(lat / PointIndex.STEP), j0 = Math.floor(lon / PointIndex.STEP);
    const out: { item: T; d: number }[] = [];
    for (let i = i0 - span; i <= i0 + span; i++) {
      for (let j = j0 - span; j <= j0 + span; j++) {
        for (const it of this.buckets.get(this.key(i, j)) ?? []) {
          const d = distanceM(lat, lon, it.lat, it.lon);
          if (d <= radiusM) out.push({ item: it, d });
        }
      }
    }
    return out.sort((a, b) => a.d - b.d);
  }
}

/** Общепит — таблица @nuqta/score (одна на «пятак» в оценке и факт «Общепит в 500 м»). */
export const FOOD_CATS = SCORE_FOOD_CATS;
/** Категории конкурентов — из таблицы format_agglomeration (@nuqta/score), одна на скоринг и карточку. */
export const COMPETITOR_CATS: Record<Format, Set<string>> = Object.fromEntries(
  (Object.keys(FORMAT_AGGLOMERATION) as Format[]).map((f) => [f, new Set(FORMAT_AGGLOMERATION[f].cats)]),
) as Record<Format, Set<string>>;

export type GridRow = { id: string; district: string; lat: number; lon: number; row: CsvRow };

export type World = {
  cells: Cell[];
  cellById: Map<string, Cell>;
  grid: Map<string, GridRow>;
  gridIndex: PointIndex<GridRow>;
  districts: Map<string, CsvRow>;
  /** Плотность населения района, чел./м² (по ячейкам грида). */
  districtDensity: Map<string, number>;
  pois: PointIndex<Poi>;
  atms: PointIndex<{ lat: number; lon: number }>;
  cameras: PointIndex<{ lat: number; lon: number }>;
  /** Очищенные объявления OLX со своими координатами (= rentMarket.index): «рядом» в карточке, фильтр бюджета, бейдж. */
  rent: PointIndex<RentSnapshotListing>;
  cellPopulation: Map<string, CellPopulation>;
  /** Медиана ставки $/м² в 1 км от центра ячейки (≥ RENT_NEAR_MIN_N объявлений), иначе null. */
  cellRent: Map<string, { medianUsdM2: number; n: number } | null>;
  /** Жители в 1,5 км от центра ячейки (компонента «Жители рядом»), null — население вокруг неизвестно. */
  cellResidents: Map<string, number | null>;
  /** Сколько точек сняла чистка (poiclean.ts). */
  poiClean: CleanStats;
  /** Снапшот $/м² по OLX (data/rent_snapshot_*.json, scripts/rent-snapshot.ts) — единственный источник аренды; нет файла — данных об аренде нет. */
  rentMarket?: RentMarket;
  sources: Record<"overture" | "buildings" | "atm" | "mvd" | "dasy" | "meta" | "siat246" | "siat2157" | "egovWage" | "rent" | "score", SourceRef>;
};

export const CELL_AREA_M2 = 500 * 500;

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Медиана ставки аренды рядом — тот же расчёт, что бейдж и фильтр бюджета (rent.ts nearRent). */
export function rentNear(world: Pick<World, "rent">, lat: number, lon: number): { medianUsdM2: number; n: number } | null {
  return nearRent(world.rent, lat, lon);
}

export function buildWorld(input: WorldInput): World {
  const { points } = input;
  const located = (input.rentSnapshot?.listings ?? []).filter((l) => l.located);
  const rent = new PointIndex(located);
  const grid = new Map<string, GridRow>(
    input.gridRows.map((r) => [r.cell_id!, { id: r.cell_id!, district: r.district!, lat: Number(r.lat), lon: Number(r.lon), row: r }]),
  );
  const cellRent = new Map<string, { medianUsdM2: number; n: number } | null>();
  for (const g of grid.values()) cellRent.set(g.id, rentNear({ rent }, g.lat, g.lon));
  // Один очищенный набор точек на оценку, факты и ориентиры (QA 20.12, п. 7).
  const { pois: poiList, stats: poiClean } = cleanPois(points.pois.map(([lat, lon, cat, name, conf]) => ({ lat, lon, cat, name, conf })));
  const centers = [...grid.values()];
  const competitors = competitorCounts(centers, poiList);
  const anchors = anchorIndex(centers, poiList);
  const foods = foodCounts(centers, poiList);
  const coverage = poiCoverage(centers, poiList);
  const cellResidents = residentsAround(centers, input.cellPopulation, RESIDENT_RADIUS_M);
  const districtRent = input.rentSnapshot?.districts ?? {};
  const cells = cellsFromGridRows(input.gridRows, { competitors, anchors, foods, coverage, shares: formatShares(poiList), residents: cellResidents }).map((c) => {
    const near = cellRent.get(c.id);
    if (near) return { ...c, rentUsdM2: near.medianUsdM2 };
    // Объявлений в 1 км мало — медиана района (n ≥ 15), с пометкой «оценка по району» (QA 20.12, п. 4).
    const d = districtRent[c.district];
    return d && d.n >= RENT_DISTRICT_MIN_N ? { ...c, rentUsdM2: d.medianUsdM2, rentEstimated: true } : { ...c, rentUsdM2: null };
  });

  const popByDistrict = new Map<string, { pop: number; n: number }>();
  for (const g of grid.values()) {
    const p = input.cellPopulation.get(g.id);
    if (!p) continue;
    const acc = popByDistrict.get(g.district) ?? { pop: 0, n: 0 };
    acc.pop += p.population;
    acc.n += 1;
    popByDistrict.set(g.district, acc);
  }
  const a = points.asOf;
  return {
    cells,
    cellById: new Map(cells.map((c) => [c.id, c])),
    grid,
    gridIndex: new PointIndex([...grid.values()]),
    districts: new Map(input.districtRows.map((r) => [r.district!, r])),
    districtDensity: new Map([...popByDistrict].map(([d, v]) => [d, v.pop / (v.n * CELL_AREA_M2)])),
    pois: new PointIndex(poiList),
    atms: new PointIndex(points.atms.map(([lat, lon]) => ({ lat, lon }))),
    cameras: new PointIndex(points.cameras.map(([lat, lon]) => ({ lat, lon }))),
    rent,
    cellPopulation: input.cellPopulation,
    cellRent,
    cellResidents,
    poiClean,
    ...(input.rentSnapshot ? { rentMarket: { snapshot: input.rentSnapshot, index: rent } } : {}),
    sources: {
      overture: { id: "overture-places", name: "", asOf: a.overture },
      buildings: { id: "overture-buildings", name: "", asOf: a.overture },
      atm: { id: "egov-atm", name: "", asOf: a.atms },
      mvd: { id: "egov-mvd-cameras", name: "", asOf: a.cameras },
      dasy: { id: "nuqta-dasymetric", name: "", asOf: "2026-12-20" },
      meta: { id: "meta-hrsl", name: "", asOf: "2019" },
      siat246: { id: "siat-246", name: "", asOf: "2025" },
      siat2157: { id: "siat-2157", name: "", asOf: "2026" },
      egovWage: { id: "egov-msb-wage", name: "", asOf: "2025" },
      rent: { id: "olx-rent", name: "", asOf: a.rent },
      score: { id: "nuqta-score", name: "", asOf: SCORE_AS_OF },
    },
  };
}

/** Радиус компоненты «Жители рядом», м. */
export const RESIDENT_RADIUS_M = 1500;

/** Жители в радиусе от центра каждой ячейки: сумма населения ячеек, чьи центры в радиусе (дасиметрия только по жилью, cell_population.csv).
 * Если население известно меньше чем у половины таких ячеек — null (нет данных). */
export function residentsAround(centers: readonly GridRow[], pop: ReadonlyMap<string, CellPopulation>, radiusM: number): Map<string, number | null> {
  const idx = new PointIndex(centers);
  return new Map(centers.map((c) => {
    let total = 0, known = 0, all = 0;
    for (const { item } of idx.within(c.lat, c.lon, radiusM)) {
      all += 1;
      const p = pop.get(item.id);
      if (!p) continue;
      known += 1;
      total += p.population;
    }
    return [c.id, all === 0 || known / all < 0.5 ? null : Math.round(total)];
  }));
}

/** Ближайшая ячейка грида к точке (центр не дальше ~400 м). */
export function cellAt(world: World, lat: number, lon: number): GridRow | null {
  return world.gridIndex.within(lat, lon, 420)[0]?.item ?? null;
}

/** Население в радиусе: сэмплы 50 м, плотность каждой точки — население её ячейки / площадь ячейки. */
export function populationInRadius(world: World, lat: number, lon: number, radiusM: number): number | null {
  const step = 50;
  const kx = M_PER_DEG_LAT * Math.cos(lat * (Math.PI / 180));
  let total = 0;
  let known = 0;
  let samples = 0;
  for (let dy = -radiusM; dy <= radiusM; dy += step) {
    for (let dx = -radiusM; dx <= radiusM; dx += step) {
      if (dx * dx + dy * dy > radiusM * radiusM) continue;
      samples++;
      const c = cellAt(world, lat + dy / M_PER_DEG_LAT, lon + dx / kx);
      const p = c && world.cellPopulation.get(c.id);
      if (!p) continue;
      known++;
      total += (p.population / CELL_AREA_M2) * step * step;
    }
  }
  return known / samples < 0.5 ? null : Math.round(total);
}
