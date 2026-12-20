// Проверки производных данных после аудита 20.12 (п. 8, 12): data/raw/derived/{points.json, cell_population.csv}.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findDataDir, loadWorld } from "./node";
import { PILE_MIN, pileCoords, splitPiles } from "./piles";
import type { DerivedPoints } from "./world";

const dir = findDataDir();
const points = JSON.parse(readFileSync(resolve(dir, "raw/derived/points.json"), "utf8")) as DerivedPoints;
const w = loadWorld();

describe("кучи на запасных координатах (п. 8)", () => {
  it(`splitPiles: ≥ ${PILE_MIN} точек на одной координате — куча, 9 — нет`, () => {
    const at = (lat: number, n: number) => Array.from({ length: n }, () => ({ lat, lon: 69.25 }));
    const r = splitPiles([...at(41.3167, 10), ...at(41.3, 9), { lat: 41.31, lon: 69.2 }]);
    expect(r).toMatchObject({ piles: 1 });
    expect(r.piled).toHaveLength(10);
    expect(r.kept).toHaveLength(10);
  });
  it("в points.json нет POI на запасных координатах; снятые посчитаны", () => {
    expect(pileCoords(points.pois.map(([lat, lon]) => ({ lat, lon }))).size).toBe(0);
    expect(points.droppedPiledPois).toEqual({ pois: 2845, coords: 40, min: PILE_MIN });
    expect(points.pois).toHaveLength(16205 - 2845);
  });
});

describe("население — только жильё (п. 12)", () => {
  it("промзона Янгихаёт (C00409: 49 зданий по ~4 000 м², без многоэтажек) — без жителей", () => {
    expect(w.cellPopulation.get("C00409")?.population).toBe(0);
    expect(w.cellPopulation.get("C00462")?.population).toBe(0);
  });
  it("сумма по району по-прежнему = SIAT 246", () => {
    const sum = [...w.grid.values()].filter((g) => g.district === "Chilonzor").reduce((s, g) => s + (w.cellPopulation.get(g.id)?.population ?? 0), 0);
    expect(Math.abs(sum - 277_000)).toBeLessThan(20);
  });
});
