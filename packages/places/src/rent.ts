// Сравнение аренды с рынком района (docs/12): снапшот $/м² по объявлениям OLX, медиана района и медиана в 1 км от точки.
// Это ставки в объявлениях, не сделки. Мало объявлений рядом → сравнения нет (null), цифры не выдумываем.
// Аудит 20.12, п. 9: один очищенный набор (cleanRent) на всё — карточка, фильтр бюджета шорт-листа, бейдж.
import type { FactTag, RentCompareResponse } from "@nuqta/contracts";
import { isOnPile, pileCoords, PILE_MIN } from "./piles";
import { cellAt, median, type PointIndex, type World } from "./world";

/** Имя файла снапшота в data/ (scripts/rent-snapshot.ts). Дата — дата выгрузки OLX, а не сборки. */
export const RENT_SNAPSHOT_FILE = "rent_snapshot_2026-12-19.json";

export type RentStats = { medianUsdM2: number; n: number; p25: number; p75: number };
/** located = false: объявление стоит на запасной координате OLX — в район и город идёт, в «рядом» нет. */
export type RentSnapshotListing = { id: string; lat: number; lon: number; areaM2: number; priceUsd: number; usdM2: number; district: string; located: boolean; url: string; title: string };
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

/** Фильтры docs/12 §1 + аудит 20.12, п. 9. Один очищенный набор объявлений на всё: медиана в карточке, фильтр бюджета шорт-листа, бейдж. */
export const RENT_AREA_MIN_M2 = 10;
export const RENT_AREA_MAX_M2 = 1000;
/** Дешевле $50/мес — посуточные и ошибки цены. */
export const RENT_MIN_PRICE_USD = 50;
/** Посуточная и почасовая аренда (по заголовку): не месячная ставка. */
export const RENT_DAILY_RE = /посуточ|сутк|почасов|в час\b|kunlik|sutkalik|soatlik/i;
/** Разумные ставки $/м²/мес: вне — ошибка площади или цены (участок на 20 000 м² за $6, «дом 12 соток» за $6 800). */
export const RENT_USD_M2_MIN = 1;
export const RENT_USD_M2_MAX = 150;
/** Забор Тьюки по log($/м²) по всему городу: [Q1 − k·IQR, Q3 + k·IQR]. По городу, а не по району: в районе бывает 5 объявлений, и p1/p99 там ничего не режет. */
export const RENT_IQR_K = 1.5;
/** Порог медианы района; меньше — берём медиану города с пометкой. */
export const RENT_DISTRICT_MIN_N = 15;
/** Меньше объявлений в 1 км — ни медианы в карточке, ни бейджа, ни фильтра бюджета («нет данных об аренде»). */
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
  if (s.length === 0) return { medianUsdM2: 0, n: 0, p25: 0, p75: 0 };
  return { medianUsdM2: r2(median(s)), n: s.length, p25: r2(percentileLinear(s, 25)), p75: r2(percentileLinear(s, 75)) };
}

/** Забор Тьюки по логарифму ставки: границы в $/м². Меньше 4 значений — без забора (только полоса RENT_USD_M2_*). */
export function logIqrFence(usdM2: readonly number[], k: number = RENT_IQR_K): { lo: number; hi: number } {
  if (usdM2.length < 4) return { lo: RENT_USD_M2_MIN, hi: RENT_USD_M2_MAX };
  const s = usdM2.map(Math.log).sort((a, b) => a - b);
  const q1 = percentileLinear(s, 25), q3 = percentileLinear(s, 75), iqr = q3 - q1;
  return { lo: r2(Math.max(RENT_USD_M2_MIN, Math.exp(q1 - k * iqr))), hi: r2(Math.min(RENT_USD_M2_MAX, Math.exp(q3 + k * iqr))) };
}

const olxId = (url: string | undefined, i: number) => /-ID([A-Za-z0-9]+)\.html/.exec(url ?? "")?.[1] ?? `row-${i}`;

export type RentRow = readonly [number, number, number, number | null, string?, string?, (string | null)?];
export type CleanRent = { listings: RentSnapshotListing[]; fence: { lo: number; hi: number }; dropped: Record<"area" | "price" | "daily" | "band" | "fence", number>; piled: number };

/**
 * Очистка объявлений OLX (аудит 20.12, п. 9): площадь 10–1000 м² обязательна, цена ≥ $50/мес, без посуточных,
 * ставка в полосе $1–150/м² и внутри забора Тьюки по городу. Объявления на «кучах» (≥ PILE_MIN на одной координате —
 * OLX ставит центр города/района вместо адреса) остаются в статистике района по району OLX, но не считаются «рядом» (located = false).
 * districtOf — район ячейки 500 м для объявлений без района OLX.
 */
export function cleanRent(rows: readonly RentRow[], districtOf: (lat: number, lon: number) => string | null): CleanRent {
  const piles = pileCoords(rows.map(([lat, lon]) => ({ lat, lon })));
  const dropped = { area: 0, price: 0, daily: 0, band: 0, fence: 0 };
  const pass: RentSnapshotListing[] = [];
  rows.forEach(([lat, lon, priceUsd, areaM2, url, title, olxDistrict], i) => {
    if (areaM2 === null || areaM2 < RENT_AREA_MIN_M2 || areaM2 > RENT_AREA_MAX_M2) return void dropped.area++;
    if (priceUsd < RENT_MIN_PRICE_USD) return void dropped.price++;
    if (RENT_DAILY_RE.test(title ?? "")) return void dropped.daily++;
    const usdM2 = r2(priceUsd / areaM2);
    if (usdM2 < RENT_USD_M2_MIN || usdM2 > RENT_USD_M2_MAX) return void dropped.band++;
    const located = !isOnPile(piles, lat, lon);
    const district = olxDistrict ?? (located ? districtOf(lat, lon) : null);
    if (!district) return;
    pass.push({ id: olxId(url, i), lat, lon, areaM2, priceUsd, usdM2, district, located, url: url ?? "", title: title ?? "" });
  });
  const fence = logIqrFence(pass.map((l) => l.usdM2));
  const listings = pass.filter((l) => {
    const ok = l.usdM2 >= fence.lo && l.usdM2 <= fence.hi;
    if (!ok) dropped.fence++;
    return ok;
  });
  return { listings, fence, dropped, piled: listings.filter((l) => !l.located).length };
}

/** Снапшот: очищенные объявления → статистика района (район OLX) и города. Тот же набор — в «мире» (world.rent). */
export function buildRentSnapshot(
  world: Pick<World, "grid" | "gridIndex" | "cellById">,
  rows: readonly RentRow[],
  meta: { fetchedAt: string; usdRate: number | null; snapshotDate: string },
): RentSnapshot {
  const { listings, fence } = cleanRent(rows, (lat, lon) => cellAt(world as World, lat, lon)?.district ?? null);
  const byDistrict = new Map<string, number[]>();
  for (const l of listings) {
    const b = byDistrict.get(l.district);
    if (b) b.push(l.usdM2);
    else byDistrict.set(l.district, [l.usdM2]);
  }
  const districts: Record<string, RentStats> = {};
  for (const d of [...byDistrict.keys()].sort()) districts[d] = rentStats(byDistrict.get(d)!);
  return {
    fetchedAt: meta.fetchedAt,
    usdRate: meta.usdRate,
    source: "olx.uz, category 11 (commercial real estate, rent), region 5 (Tashkent); asking prices, not deals",
    snapshotDate: meta.snapshotDate,
    filters: `area ${RENT_AREA_MIN_M2}-${RENT_AREA_MAX_M2} m2 required, price >= $${RENT_MIN_PRICE_USD}/month, no daily/hourly, usdM2 in [${RENT_USD_M2_MIN}, ${RENT_USD_M2_MAX}] and inside city Tukey fence on log(usdM2) k=${RENT_IQR_K}: [${fence.lo}, ${fence.hi}]; district = OLX district (else district of the 500 m cell); listings on shared fallback coordinates (>= ${PILE_MIN} on one point) count for district/city but not as near (located=false)`,
    city: rentStats(listings.map((l) => l.usdM2)),
    districts,
    listings,
  };
}

/** Медиана ставки $/м² в 1 км по объявлениям со своими координатами; < RENT_NEAR_MIN_N — null («нет данных об аренде»). */
export function nearRent(index: PointIndex<RentSnapshotListing>, lat: number, lon: number): { medianUsdM2: number; n: number } | null {
  const xs = index.within(lat, lon, RENT_NEAR_RADIUS_M).map((x) => x.item.usdM2);
  return xs.length >= RENT_NEAR_MIN_N ? { medianUsdM2: r2(median(xs)), n: xs.length } : null;
}

/** index — только объявления со своими координатами (located). */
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
  const nr = nearRent(market.index, lat, lon);
  let near: RentComparison["near"] = null;
  if (nr && base.n > 0) {
    const dp = deltaPct(nr.medianUsdM2, base.medianUsdM2);
    near = { medianUsdM2: nr.medianUsdM2, n: nr.n, deltaPct: dp, tone: rentTone(dp) };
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
