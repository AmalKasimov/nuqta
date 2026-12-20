// «Мир» place-билдера: грид, районы, точки (POI, банкоматы, камеры, аренда) и население ячеек — в памяти, с пространственным индексом.
import type { Format, SourceRef } from "@nuqta/contracts";
import type { RentMarket, RentSnapshot } from "./rent";
import { FORMAT_AGGLOMERATION, anchorIndex, cellsFromGridRows, competitorCounts, type Cell, type CsvRow } from "@nuqta/score";

/** Формат data/raw/derived/points.json (scripts/ingest/derive.ts). */
export type DerivedPoints = {
  asOf: Record<"overture" | "atms" | "cameras" | "rent", string>;
  pois: [number, number, string, string, number][];
  atms: [number, number][];
  cameras: [number, number][];
  rent: [number, number, number, number | null, string?, string?][];
};
export type CellPopulation = { population: number; women: number | null; youth: number | null };
export type WorldInput = { gridRows: CsvRow[]; districtRows: CsvRow[]; points: DerivedPoints; cellPopulation: Map<string, CellPopulation>; rentSnapshot?: RentSnapshot };

export type Poi = { lat: number; lon: number; cat: string; name: string; conf: number };
export type RentPoint = { lat: number; lon: number; priceUsd: number; areaM2: number | null; url?: string; title?: string };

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

export const FOOD_CATS = new Set(["restaurant", "cafe", "coffee_shop", "fast_food_restaurant", "casual_eatery", "bar", "lounge"]);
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
  rent: PointIndex<RentPoint>;
  cellPopulation: Map<string, CellPopulation>;
  /** Медиана аренды в 1 км от центра ячейки (≥ RENT_MIN_LISTINGS объявлений), иначе null. */
  cellRent: Map<string, { medianUsd: number; listings: number } | null>;
  /** Снапшот $/м² по OLX для бейджа «дороже/дешевле района» (docs/12); нет файла — нет бейджа. */
  rentMarket?: RentMarket;
  sources: Record<"overture" | "buildings" | "atm" | "mvd" | "dasy" | "meta" | "siat246" | "siat2157" | "egovWage" | "rent" | "score", SourceRef>;
};

export const CELL_AREA_M2 = 500 * 500;
export const RENT_RADIUS_M = 1000;
export const RENT_MIN_LISTINGS = 3;

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function rentNear(world: Pick<World, "rent">, lat: number, lon: number): { medianUsd: number; listings: number } | null {
  const near = world.rent.within(lat, lon, RENT_RADIUS_M);
  if (near.length < RENT_MIN_LISTINGS) return null;
  return { medianUsd: Math.round(median(near.map((r) => r.item.priceUsd))), listings: near.length };
}

export function buildWorld(input: WorldInput): World {
  const { points } = input;
  const rent = new PointIndex(points.rent.map(([lat, lon, priceUsd, areaM2, url, title]) => ({ lat, lon, priceUsd, areaM2, ...(url ? { url } : {}), ...(title ? { title } : {}) })));
  const grid = new Map<string, GridRow>(
    input.gridRows.map((r) => [r.cell_id!, { id: r.cell_id!, district: r.district!, lat: Number(r.lat), lon: Number(r.lon), row: r }]),
  );
  const cellRent = new Map<string, { medianUsd: number; listings: number } | null>();
  for (const g of grid.values()) cellRent.set(g.id, rentNear({ rent }, g.lat, g.lon));
  const poiList = points.pois.map(([lat, lon, cat, name, conf]) => ({ lat, lon, cat, name, conf }));
  const competitors = competitorCounts([...grid.values()], poiList);
  const anchors = anchorIndex([...grid.values()], poiList);
  const cells = cellsFromGridRows(input.gridRows, { precomputed: true, competitors, anchors }).map((c) => ({ ...c, rentUsd: cellRent.get(c.id)?.medianUsd ?? null }));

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
    ...(input.rentSnapshot ? { rentMarket: { snapshot: input.rentSnapshot, index: new PointIndex(input.rentSnapshot.listings) } } : {}),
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
      score: { id: "nuqta-score", name: "", asOf: "2026-12-16" },
    },
  };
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
