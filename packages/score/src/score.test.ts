import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  FORMAT_DEFAULT_AREA_M2, FORMAT_WEIGHTS, NEUTRAL_PERCENTILE, anchorIndex, cellsFromGridCsv, clusterValue, competitorCounts, countWithin, distanceWeight, foodCounts,
  formatShares, minCoverage, parseCsv, percentileOf, percentileRanks, percentileRanksOrNeutral, poiCoverage, pointCell, rentEstimateUsd, rivalValue, roundHalfDown, scoreCell, shortlist, type Cell,
} from "./index";

const read = (p: string) => readFileSync(fileURLToPath(new URL(`../../../data/${p}`, import.meta.url)), "utf8");
const csv = read("grid_500m_tashkent.csv");
const pois = (JSON.parse(read("raw/derived/points.json")) as { pois: [number, number, string][] }).pois.map(([lat, lon, cat]) => ({ lat, lon, cat }));
const centers = parseCsv(csv).map((r) => ({ id: r.cell_id!, lat: Number(r.lat), lon: Number(r.lon) }));
// Как в «мире» мест: конкуренты и якоря спроса с весом по расстоянию (соседние квадраты, 20.12), общепит в 500 м по точкам (аудит 20.12).
const cells = cellsFromGridCsv(csv, { competitors: competitorCounts(centers, pois), anchors: anchorIndex(centers, pois), foods: foodCounts(centers, pois) });

describe("rounding", () => {
  it("половина вниз", () => {
    expect(roundHalfDown(76.5)).toBe(76);
    expect(roundHalfDown(76.50000000000001)).toBe(76);
    expect(roundHalfDown(76.51)).toBe(77);
    expect(roundHalfDown(75.3)).toBe(75);
  });
});

describe("percentileRanks", () => {
  it("0–100, монотонно, ничьи — общий ранг", () => {
    const p = percentileRanks([5, 1, 3, 3, 9]);
    expect(p[1]).toBe(0);
    expect(p[4]).toBe(100);
    expect(p[2]).toBe(p[3]);
    expect(p[0]).toBeGreaterThan(p[2]!);
  });
});

describe("weights", () => {
  it("суммы весов = 1", () => {
    for (const w of Object.values(FORMAT_WEIGHTS)) {
      expect(Object.values(w.weights).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    }
  });
});

describe("shortlist coffee / Chilonzor (docs/08 §3; пересчёт после аудита 20.12)", () => {
  const q = { format: "coffee" as const, districts: ["Chilonzor"] };
  it("топ-4 — контрольные ячейки и значения", () => {
    const top = shortlist(cells, q).map((e) => [e.cellId, e.score]);
    expect(top).toEqual([["C01400", 76], ["C01465", 76], ["C01401", 75], ["C01265", 74]]);
  });
  it("равные округлённые скоры упорядочены по точному (75,9 > 75,75), подпись — «точный ниже»", () => {
    const s = shortlist(cells, q);
    expect(s.map((e) => e.scoreExact)).toEqual([75.9, 75.75, 74.5625, 74.3625]);
    expect(s[1]!.reasonInputs).toMatchObject({ tiedWith: "C01400", tieBrokenBy: "exact" });
    expect(s[2]!.reasonInputs.tiedWith).toBeUndefined();
  });
  it("у каждой компоненты есть сырое значение и источник", () => {
    for (const c of shortlist(cells, q)[0]!.components) {
      expect(c.source.id).toBeTruthy();
      expect(c.rawUnit).toBeTruthy();
      expect(c.raw).not.toBeUndefined();
    }
  });
});

describe("агломерация (PATCH-01)", () => {
  const comp = (id: string, f: "coffee" | "pharmacy") => scoreCell(cells.find((c) => c.id === id)!, f).components.find((c) => c.key === "competition")!;
  it("кластер: растёт до насыщения, дальше падает, не ниже 0", () => {
    expect(clusterValue(0, 8)).toBe(0);
    expect(clusterValue(4, 8)).toBe(0.5);
    expect(clusterValue(8, 8)).toBe(1);
    expect(clusterValue(12, 8)).toBe(0.5);
    expect(clusterValue(30, 8)).toBe(0);
  });
  it("вес по расстоянию: до радиуса 1, к краю кольца 0", () => {
    expect(distanceWeight(200, 300, 800)).toBe(1);
    expect(distanceWeight(550, 300, 800)).toBe(0.5);
    expect(distanceWeight(900, 300, 800)).toBe(0);
  });
  it("кофейня: соседи-кофейни дают плюс (C01400 больше кафе рядом с весом, чем EVOS)", () => {
    expect(comp("C01400", "coffee").raw).toBe(8.04);
    expect(comp("C01395", "coffee").raw!).toBeLessThan(comp("C01400", "coffee").raw!);
    expect(comp("C01400", "coffee").percentile).toBeGreaterThan(comp("C01395", "coffee").percentile);
    expect(comp("C01400", "coffee").kind).toBe("cluster");
  });
  it("аптека: конкурент рядом — минус (rival, 300 м)", () => {
    const all = cells.map((c) => scoreCell(c, "pharmacy").components.find((x) => x.key === "competition")!);
    const none = all.find((c) => c.raw === 0)!;
    const crowded = all.reduce((a, b) => ((b.raw ?? 0) > (a.raw ?? 0) ? b : a));
    expect(crowded.kind).toBe("rival");
    expect(crowded.percentile).toBeLessThan(none.percentile);
  });
});

describe("фильтры", () => {
  it("near, остальные форматы", () => {
    const near = shortlist(cells, { format: "lavash", near: { lat: 41.27941, lon: 69.19804, radiusM: 1000 } });
    expect(near.length).toBe(4);
    for (const e of near) expect(Math.abs(e.lat - 41.27941)).toBeLessThan(0.02);
    for (const f of ["lavash", "pharmacy", "minimarket"] as const) {
      const s = scoreCell(cells.find((c) => c.id === "C01530")!, f);
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(100);
    }
  });
});

describe("бюджет аренды: ставка $/м² × площадь (аудит 20.12, п. 9)", () => {
  const base = cells[0]!;
  const X: Cell = { ...base, id: "X", rentUsdM2: 15 }; // 15 × 60 = $900
  const Y: Cell = { ...base, id: "Y", rentUsdM2: 8 }; // 8 × 60 = $480
  const Z: Cell = { ...base, id: "Z", rentUsdM2: null }; // нет данных
  it("площадь по умолчанию для кофейни — 60 м²", () => {
    expect(FORMAT_DEFAULT_AREA_M2.coffee).toBe(60);
    expect(rentEstimateUsd(X, "coffee")).toBe(900);
    expect(rentEstimateUsd(Z, "coffee")).toBeNull();
  });
  it("дороже бюджета отсеивается; без данных остаётся с rentKnown = false", () => {
    const s = shortlist([X, Y, Z], { format: "coffee", rentMaxUsd: 700 });
    expect(s.map((e) => e.cellId).sort()).toEqual(["Y", "Z"]);
    expect(s.find((e) => e.cellId === "Z")!.reasonInputs.rentKnown).toBe(false);
    expect(s.find((e) => e.cellId === "Y")!.reasonInputs.rentKnown).toBe(true);
  });
  it("своя площадь из запроса: 40 м² × $15 = $600 ≤ $700", () => {
    expect(shortlist([X], { format: "coffee", rentMaxUsd: 700, areaM2: 40 }).map((e) => e.cellId)).toEqual(["X"]);
    expect(shortlist([X], { format: "coffee", rentMaxUsd: 599, areaM2: 40 })).toHaveLength(0);
  });
});

describe("одна база процентилей — живые ячейки (аудит 20.12, п. 10)", () => {
  it("каждая компонента ранжирована по живым ячейкам: максимум 100 там, где максимум один", () => {
    for (const k of ["resident", "daytime", "pyatak"] as const) {
      const v = cells.map((c) => c.components.coffee[k].percentile);
      expect(Math.max(...v)).toBe(100);
    }
    expect(Math.min(...cells.map((c) => c.components.coffee.resident.percentile))).toBe(0);
  });
  it("пятак без общепита в 500 м — ниже любого места с общепитом", () => {
    const zero = cells.filter((c) => c.components.coffee.pyatak.raw === 0);
    const some = cells.filter((c) => (c.components.coffee.pyatak.raw ?? 0) > 0);
    expect(zero.length).toBeGreaterThan(0);
    expect(Math.max(...zero.map((c) => c.components.coffee.pyatak.percentile))).toBeLessThan(Math.min(...some.map((c) => c.components.coffee.pyatak.percentile)));
  });
  it("пятак = общепит (FOOD_CATS) в 500 м от центра — тот же счёт, что факт карточки", () => {
    const c = cells.find((x) => x.id === "C01395")!;
    const food = pois.filter((p) => ["restaurant", "cafe", "coffee_shop", "fast_food_restaurant", "casual_eatery", "bar", "lounge"].includes(p.cat));
    expect(c.components.coffee.pyatak.raw).toBe(countWithin(c.lat, c.lon, food, 500));
  });
  it("percentileRanksOrNeutral: null → 50, остальные ранжируются между собой", () => {
    expect(percentileRanksOrNeutral([null, 1, 3, null, 2])).toEqual([50, 0, 100, 50, 50]);
  });
});

describe("динамика: ранжируем то же число, что показываем (аудит 20.12, п. 11)", () => {
  it("рост торговых субъектов выше → процентиль выше (Мирабад 9,7 % < Олмазор 9,9 %)", () => {
    const byDistrict = new Map(cells.map((c) => [c.district, c.components.coffee.momentum]));
    const known = [...byDistrict.values()].filter((m) => m.raw !== null).sort((a, b) => a.raw! - b.raw!);
    for (let i = 1; i < known.length; i++) expect(known[i]!.percentile).toBeGreaterThan(known[i - 1]!.percentile);
    expect(byDistrict.get("Mirobod")!.raw).toBe(9.7);
    expect(byDistrict.get("Mirobod")!.percentile).toBeLessThan(byDistrict.get("Olmazor")!.percentile);
  });
});

describe("Yangi Toshkent: статистики района нет (аудит 20.12, п. 14)", () => {
  it("зарплата и динамика — null и нейтральные 50, не подставленная медиана", () => {
    const yt = cells.filter((c) => c.district === "Yangi Toshkent");
    expect(yt.length).toBeGreaterThan(0);
    for (const c of yt) {
      expect(c.components.coffee.wealth).toMatchObject({ raw: null, percentile: NEUTRAL_PERCENTILE });
      expect(c.components.coffee.momentum).toMatchObject({ raw: null, percentile: NEUTRAL_PERCENTILE });
    }
  });
});

describe("точка вместо центра квадрата", () => {
  it("percentileOf: 0–100 и равен процентилю ячейки при том же значении", () => {
    expect(percentileOf([1, 2, 3], 99)).toBe(100);
    expect(percentileOf([1, 2, 3], -1)).toBe(0);
    const vals = [5, 1, 3, 3, 9];
    const ranks = percentileRanks(vals);
    vals.forEach((v, i) => expect(percentileOf(vals.filter((_, j) => j !== i), v)).toBe(ranks[i]));
  });
  it("точка в центре своей ячейки даёт ту же оценку, что ячейка", () => {
    const c = cells.find((x) => x.id === "C01331")!;
    const pt = pointCell(cells, c, c.lat, c.lon, pois);
    expect(scoreCell(pt, "coffee").scoreExact).toBe(scoreCell(c, "coffee").scoreExact);
  });
});

describe("QA 20.12: жители, покрытие данными, ничьи, ячейки без данных", () => {
  const residents = new Map(centers.map((c, i) => [c.id, i % 7 === 0 ? null : i * 10]));
  const coverage = poiCoverage(centers, pois);
  const shares = formatShares(pois);
  const q = cellsFromGridCsv(csv, { competitors: competitorCounts(centers, pois), anchors: anchorIndex(centers, pois), foods: foodCounts(centers, pois), residents, coverage, shares });
  it("жители: raw = переданное число в 1,5 км, null → нейтральные 50", () => {
    const c = q.find((x) => residents.get(x.id) === null)!;
    expect(c.components.coffee.resident).toMatchObject({ raw: null, percentile: NEUTRAL_PERCENTILE, rawUnit: "жителей в 1,5 км" });
    const k = q.find((x) => residents.get(x.id) != null)!;
    expect(k.components.coffee.resident.raw).toBe(residents.get(k.id));
  });
  it("порог покрытия = ⌈1 / доля формата⌉; ниже — конкуренция неизвестна и нейтральна", () => {
    expect(minCoverage(0.02)).toBe(50);
    expect(minCoverage(0)).toBe(Number.POSITIVE_INFINITY);
    const thin = q.filter((c) => (c.poiCount500 ?? 0) < minCoverage(shares.pharmacy));
    expect(thin.length).toBeGreaterThan(0);
    for (const c of thin) expect(c.components.pharmacy.competition).toMatchObject({ known: false, percentile: NEUTRAL_PERCENTILE });
  });
  it("rival: ноль при хорошем покрытии — 100, максимум — 0, равные не делят ранг", () => {
    expect(rivalValue([0, 0, 0, 1, 2, 5], 0, 1)).toBe(100);
    expect(rivalValue([0, 0, 0, 1, 2, 5], 5, 1)).toBe(0);
    expect(rivalValue([0, 0, 0, 1, 2, 5], 1, 1)).toBe(40);
    expect(rivalValue([0, 1, 2], 1, 0)).toBeCloseTo(100 * (2 / 3), 10);
  });
  it("жители неизвестны и в 500 м ни одной точки → noData, в шорт-лист не попадает", () => {
    const nod = q.filter((c) => c.noData);
    for (const c of nod) expect(c.components.coffee.resident.raw).toBeNull();
    const s = shortlist(q, { format: "coffee", limit: q.length });
    expect(s.some((e) => q.find((c) => c.id === e.cellId)!.noData)).toBe(false);
  });
  it("точка в центре своей ячейки — та же оценка и при покрытии/неизвестной конкуренции", () => {
    for (const id of ["C01331", "C00702"]) {
      const c = q.find((x) => x.id === id);
      if (!c) continue;
      const pt = pointCell(q, c, c.lat, c.lon, pois);
      for (const f of ["coffee", "pharmacy", "minimarket"] as const) expect(scoreCell(pt, f).scoreExact).toBe(scoreCell(c, f).scoreExact);
    }
  });
  it("с бюджетом: места с известной ставкой в бюджете — выше мест без данных; оценка района помечена", () => {
    const base = q[0]!;
    const A: Cell = { ...base, id: "A", rentUsdM2: null };
    const B: Cell = { ...base, id: "B", rentUsdM2: 5, rentEstimated: true, components: q[1]!.components };
    const s = shortlist([A, B], { format: "coffee", rentMaxUsd: 700 });
    expect(s.map((e) => e.cellId)).toEqual(["B", "A"]);
    expect(s[0]!.reasonInputs).toMatchObject({ rentKnown: false, rentEstimated: true });
  });
});
