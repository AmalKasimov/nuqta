// Контрольные значения docs/08 §3 на фикстурах (сид = живой расчёт @nuqta/places). C01529 выпадает фильтром аренды ≤ $700 (медиана OLX в 1 км выше).
import { describe, expect, it } from "vitest";
import { EVOS_PLACE_ID, measurementDemoEvos, places, shortlistCoffeeChilonzor } from "./index";

describe("docs/08 §3 control values", () => {
  it("coffee / Chilonzor shortlist", () => {
    const ps = shortlistCoffeeChilonzor.response.places;
    expect(ps.map((p) => [places.find((d) => d.placeId === p.placeId)?.cellId, p.score])).toEqual([
      ["C01395", 72], ["C01331", 72], ["C01330", 71], ["C01396", 70],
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
