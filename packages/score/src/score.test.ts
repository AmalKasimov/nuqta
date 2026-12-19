import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FORMAT_WEIGHTS, cellsFromGridCsv, percentileRanks, roundHalfDown, scoreCell, shortlist } from "./index";

const csv = readFileSync(fileURLToPath(new URL("../../../data/grid_500m_tashkent.csv", import.meta.url)), "utf8");
const cells = cellsFromGridCsv(csv, { precomputed: true });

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

describe("shortlist coffee / Chilonzor (docs/08 §3)", () => {
  const q = { format: "coffee" as const, districts: ["Chilonzor"] };
  it("топ-3 по скору — контрольные ячейки и значения", () => {
    const top = shortlist(cells, q).map((e) => [e.cellId, e.score]);
    expect(top.slice(0, 3)).toEqual([["C01530", 76], ["C01400", 76], ["C01466", 75]]);
  });
  it("С01530 = 76,5 точно, округляется вниз; ничья C01530/C01400 по 76 решается дневным потоком", () => {
    const e = shortlist(cells, q);
    expect(e[0]!.scoreExact).toBe(76.5);
    expect(e[0]!.score).toBe(76);
    expect(e[1]!.reasonInputs.tieBrokenBy).toBe("daytime");
    expect(e[1]!.reasonInputs.tiedWith).toBe("C01530");
  });
  it("с якорем EVOS (C01395) — ровно контрольная четвёрка, EVOS = 71", () => {
    const top = shortlist(cells, { ...q, pinned: ["C01395"] }).map((e) => [e.cellId, e.score]);
    expect(top).toEqual([["C01530", 76], ["C01400", 76], ["C01466", 75], ["C01395", 71]]);
  });
  it("у каждой компоненты есть сырое значение и источник", () => {
    for (const c of shortlist(cells, q)[0]!.components) {
      expect(c.source.id).toBeTruthy();
      expect(c.rawUnit).toBeTruthy();
      expect(c.raw).not.toBeUndefined();
    }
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
