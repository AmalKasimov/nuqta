// Сравнение аренды с рынком района (docs/12): снапшот $/м² по объявлениям OLX, медиана района и медиана в 1 км от точки.
// Это ставки в объявлениях, не сделки. Нет снапшота или мало объявлений рядом → сравнения нет (null), цифры не выдумываем.
import type { FactTag, RentCompareResponse } from "@nuqta/contracts";
import { cellAt, median, type PointIndex, type World } from "./world";

/** Имя файла снапшота в data/ (scripts/rent-snapshot.ts). Дата — дата выгрузки OLX, а не сборки. */
export const RENT_SNAPSHOT_FILE = "rent_snapshot_2026-12-19.json";

export type RentStats = { medianUsdM2: number; n: number; p25: number; p75: number };
export type RentSnapshotListing = { id: string; lat: number; lon: number; areaM2: number; priceUsd: number; usdM2: number; district: string; url: string };
export type RentSnapshot = {
  fetchedAt: string;
  /** Курс UZS за $1, по которому цены в сумах переведены в $ при ingest (scripts/ingest/derive.ts). */
  usdRate: number | null;
  source: string;
  /** Дата снапшота OLX (YYYY-MM-DD) — asOf у фактов. */
  snapshotDate: string;
  filters: string;
  city: RentStats;
  districts: Record<string, RentStats>;
  listings: RentSnapshotListing[];
};

/** Фильтры docs/12 §1. */
export const RENT_AREA_MIN_M2 = 10;
export const RENT_AREA_MAX_M2 = 1000;
/** Дешевле $50/мес — посуточные и ошибки цены (то же правило, что у списка объявлений в карточке). */
export const RENT_MIN_PRICE_USD = 50;
/** Порог медианы района; меньше — берём медиану города с пометкой. */
export const RENT_DISTRICT_MIN_N = 15;
/** Меньше объявлений в 1 км — бейдж не показываем. */
export const RENT_NEAR_MIN_N = 5;
export const RENT_NEAR_RADIUS_M = 1000;
/** Порог тона бейджа, %: ≤ −5 дешевле, ≥ +5 дороже. */
export const RENT_TONE_PCT = 5;

const r2 = (x: number) => Math.round(x * 100) / 100;

/** Перцентиль по ближайшему рангу (p ∈ (0, 100]): значение из выборки, без интерполяции. */
export function percentileRank(sorted: readonly number[], p: number): number {
  const k = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return sorted[k - 1]!;
}

/** Линейный перцентиль (для p25/p75 в снапшоте). */
export function percentileLinear(sorted: readonly number[], p: number): number {
  if (sorted.length === 1) return sorted[0]!;
  const pos = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(sorted.length - 1, lo + 1);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export function rentStats(usdM2: readonly number[]): RentStats {
  const s = [...usdM2].sort((a, b) => a - b);
  return { medianUsdM2: r2(median(s)), n: s.length, p25: r2(percentileLinear(s, 25)), p75: r2(percentileLinear(s, 75)) };
}

/** Оставить ставки внутри [p1, p99] своей группы (ближайший ранг). */
export function trimPercentiles<T extends { usdM2: number }>(xs: readonly T[]): T[] {
  if (xs.length === 0) return [];
  const s = xs.map((x) => x.usdM2).sort((a, b) => a - b);
  const lo = percentileRank(s, 1), hi = percentileRank(s, 99);
  return xs.filter((x) => x.usdM2 >= lo && x.usdM2 <= hi);
}

const olxId = (url: string | undefined, i: number) => /-ID([A-Za-z0-9]+)\.html/.exec(url ?? "")?.[1] ?? `row-${i}`;

/** Снапшот из «мира»: объявления points.json → район по ячейке грида 500 м → фильтры → статистика района и города. */
export function buildRentSnapshot(
  world: Pick<World, "grid" | "gridIndex" | "cellById">,
  rows: readonly [number, number, number, number | null, string?, string?][],
  meta: { fetchedAt: string; usdRate: number | null; snapshotDate: string },
): RentSnapshot {
  const raw: RentSnapshotListing[] = [];
  rows.forEach(([lat, lon, priceUsd, areaM2, url], i) => {
    if (areaM2 === null || areaM2 < RENT_AREA_MIN_M2 || areaM2 > RENT_AREA_MAX_M2 || priceUsd < RENT_MIN_PRICE_USD) return;
    const g = cellAt(world as World, lat, lon);
    if (!g) return;
    raw.push({ id: olxId(url, i), lat, lon, areaM2, priceUsd, usdM2: r2(priceUsd / areaM2), district: g.district, url: url ?? "" });
  });
  const byDistrict = new Map<string, RentSnapshotListing[]>();
  for (const l of raw) {
    const b = byDistrict.get(l.district);
    if (b) b.push(l);
    else byDistrict.set(l.district, [l]);
  }
  const listings: RentSnapshotListing[] = [];
  const districts: Record<string, RentStats> = {};
  for (const d of [...byDistrict.keys()].sort()) {
    const kept = trimPercentiles(byDistrict.get(d)!);
    listings.push(...kept);
    districts[d] = rentStats(kept.map((l) => l.usdM2));
  }
  return {
    fetchedAt: meta.fetchedAt,
    usdRate: meta.usdRate,
    source: "olx.uz, category 11 (commercial real estate, rent), region 5 (Tashkent); asking prices, not deals",
    snapshotDate: meta.snapshotDate,
    filters: `area ${RENT_AREA_MIN_M2}-${RENT_AREA_MAX_M2} m2, area required, price >= $${RENT_MIN_PRICE_USD}/month, usdM2 within p1-p99 per district; district = district of the nearest 500 m grid cell`,
    city: rentStats(listings.map((l) => l.usdM2)),
    districts,
    listings,
  };
}

export type RentMarket = { snapshot: RentSnapshot; index: PointIndex<RentSnapshotListing> };

export type RentTone = FactTag["tone"];
/** Тон по округлённой дельте в %, той же, что в тексте бейджа. */
export function rentTone(deltaPct: number): RentTone {
  if (deltaPct <= -RENT_TONE_PCT) return "good";
  if (deltaPct >= RENT_TONE_PCT) return "bad";
  return "neutral";
}
export const deltaPct = (value: number, base: number) => Math.round((value / base - 1) * 100);

export type RentComparison = {
  /** База: медиана района (n ≥ 15) или города, если в районе мало объявлений. */
  base: "district" | "city";
  district: string;
  districtMedianUsdM2: number;
  nDistrict: number;
  /** null, если в 1 км меньше 5 объявлений: тогда бейджа нет. */
  near: { medianUsdM2: number; n: number; deltaPct: number; tone: RentTone } | null;
  snapshotDate: string;
};

export function compareRent(market: RentMarket, district: string, lat: number, lon: number): RentComparison {
  const { snapshot } = market;
  const ds = snapshot.districts[district];
  const useDistrict = !!ds && ds.n >= RENT_DISTRICT_MIN_N;
  const base = useDistrict ? ds : snapshot.city;
  const nearXs = market.index.within(lat, lon, RENT_NEAR_RADIUS_M).map((x) => x.item.usdM2);
  let near: RentComparison["near"] = null;
  if (nearXs.length >= RENT_NEAR_MIN_N && base.n > 0) {
    const m = r2(median(nearXs));
    const dp = deltaPct(m, base.medianUsdM2);
    near = { medianUsdM2: m, n: nearXs.length, deltaPct: dp, tone: rentTone(dp) };
  }
  return { base: useDistrict ? "district" : "city", district, districtMedianUsdM2: base.medianUsdM2, nDistrict: base.n, near, snapshotDate: snapshot.snapshotDate };
}

/** Ответ GET /api/rent/compare: со ставкой предложения (priceUsd/areaM2) сравниваем её с медианой рядом (нет — района), без неё — рядом к району. */
export function rentCompareResponse(c: RentComparison, offer?: { priceUsd: number; areaM2: number }): RentCompareResponse {
  const head = {
    districtMedianUsdM2: c.districtMedianUsdM2, base: c.base, nDistrict: c.nDistrict,
    nearMedianUsdM2: c.near?.medianUsdM2 ?? null, nNear: c.near?.n ?? 0, snapshotDate: c.snapshotDate,
  };
  if (offer) {
    const offeredUsdM2 = r2(offer.priceUsd / offer.areaM2);
    const ref = c.near?.medianUsdM2 ?? (c.nDistrict > 0 ? c.districtMedianUsdM2 : null);
    const dp = ref ? deltaPct(offeredUsdM2, ref) : null;
    return { ...head, offeredUsdM2, deltaPct: dp, tone: dp === null ? null : rentTone(dp) };
  }
  return { ...head, deltaPct: c.near?.deltaPct ?? null, tone: c.near?.tone ?? null };
}
