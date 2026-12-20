// Контрольные значения docs/08 §3 на фикстурах (сид = живой расчёт @nuqta/places), после PATCH-01 (агломерация) и 20.12 (соседние квадраты с весом, якоря спроса). C01400 выпадает фильтром аренды ≤ $700.
import { describe, expect, it } from "vitest";
import { EVOS_PLACE_ID, measurementDemoEvos, places, shortlistCoffeeChilonzor } from "./index";

describe("docs/08 §3 control values", () => {
  it("coffee / Chilonzor shortlist", () => {
    const ps = shortlistCoffeeChilonzor.response.places;
    expect(ps.map((p) => [places.find((d) => d.placeId === p.placeId)?.cellId, p.score])).toEqual([
      ["C01331", 73], ["C01530", 72], ["C01265", 72], ["C01401", 72],
    ]);
  });

  it("EVOS card", () => {
    const evos = places.find((p) => p.placeId === EVOS_PLACE_ID)!;
    const facts = evos.sections.flatMap((s) => s.facts);
    const residents = facts.find((f) => f.label.startsWith("Жители в 500"))!;
    expect(residents.approx).toBe(true);
    expect(Number(residents.value)).toBeGreaterThan(1000);
    expect(facts.map((f) => [f.label, f.value])).toEqual(expect.arrayContaining([
      ["Общепит в 500 м", 12], ["Банкоматы в 500 м", 32], ["Камеры МВД в 500 м", 8],
    ]));
  });

  it("demo measurement", () => {
    expect(measurementDemoEvos.demo).toBe(true);
    const sum = measurementDemoEvos.hourly.weekday.reduce<number>((a, b) => a + (b ?? 0), 0);
    expect(sum).toBe(9840);
  });
});
