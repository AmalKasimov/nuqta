// Фикстуры (сид) обязаны совпадать с выдачей packages/score на том же гриде — иначе демо покажет не то, что считает модель.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cellsFromGridCsv, shortlist } from "@nuqta/score";
import { places, shortlistCoffeeChilonzor } from "./index";

const csv = readFileSync(fileURLToPath(new URL("../../../data/grid_500m_tashkent.csv", import.meta.url)), "utf8");

describe("fixtures = @nuqta/score", () => {
  it("shortlist coffee / Chilonzor", () => {
    const { request, response } = shortlistCoffeeChilonzor;
    const fromScore = shortlist(cellsFromGridCsv(csv, { precomputed: true }), { format: request.format, districts: request.districts })
      .map((e) => [e.cellId, e.score]);
    const fromFixtures = response.places.map((p) => [places.find((d) => d.placeId === p.placeId)!.cellId, p.score]);
    expect(fromFixtures).toEqual(fromScore);
  });
});
