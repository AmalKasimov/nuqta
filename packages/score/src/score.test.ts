import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FORMAT_WEIGHTS, anchorIndex, cellsFromGridCsv, clusterValue, competitorCounts, distanceWeight, parseCsv, percentileRanks, roundHalfDown, scoreCell, shortlist } from "./index";

const read = (p: string) => readFileSync(fileURLToPath(new URL(`../../../data/${p}`, import.meta.url)), "utf8");
const csv = read("grid_500m_tashkent.csv");
const pois = (JSON.parse(read("raw/derived/points.json")) as { pois: [number, number, string][] }).pois.map(([lat, lon, cat]) => ({ lat, lon, cat }));
const centers = parseCsv(csv).map((r) => ({ id: r.cell_id!, lat: Number(r.lat), lon: Number(r.lon) }));
// Как в «мире» мест: конкуренты и якоря спроса с весом по расстоянию (соседние квадраты, 20.12).
const cells = cellsFromGridCsv(csv, { precomputed: true, competitors: competitorCounts(centers, pois), anchors: anchorIndex(centers, pois) });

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

describe("shortlist coffee / Chilonzor (docs/08 §3, PATCH-01 + соседние квадраты и якоря 20.12)", () => {
  const q = { format: "coffee" as const, districts: ["Chilonzor"] };
  it("топ-4 — контрольные ячейки и значения после агломерации", () => {
    const top = shortlist(cells, q).map((e) => [e.cellId, e.score]);
    expect(top).toEqual([["C01400", 74], ["C01466", 74], ["C01331", 73], ["C01465", 73]]);
  });
  it("равные округлённые скоры упорядочены по точному (74,1 > 73,55; 72,975 > 72,75)", () => {
    expect(shortlist(cells, q).map((e) => e.scoreExact)).toEqual([74.1, 73.55, 72.975, 72.75]);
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
  it("near, rentMaxUsd, остальные форматы", () => {
    const near = shortlist(cells, { format: "lavash", near: { lat: 41.27941, lon: 69.19804, radiusM: 1000 } });
    expect(near.length).toBe(4);
    for (const e of near) expect(Math.abs(e.lat - 41.27941)).toBeLessThan(0.02);
    const c0 = { ...cells[0]!, id: "X", rentUsd: 900 };
    const c1 = { ...cells[0]!, id: "Y", rentUsd: 500 };
    expect(shortlist([c0, c1], { format: "coffee", rentMaxUsd: 700 }).map((e) => e.cellId)).toEqual(["Y"]);
    for (const f of ["lavash", "pharmacy", "minimarket"] as const) {
      const s = scoreCell(cells.find((c) => c.id === "C01530")!, f);
      expect(s.score).toBeGreaterThanOrEqual(0);
      expect(s.score).toBeLessThanOrEqual(100);
    }
  });
});
