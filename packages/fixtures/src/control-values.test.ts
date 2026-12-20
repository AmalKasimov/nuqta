// Контрольные значения docs/08 §3 на фикстурах (сид = живой расчёт @nuqta/places), после PATCH-01 (агломерация), 20.12 (соседние квадраты с весом, якоря спроса)
// и аудита 20.12 (п. 8–15: кучи POI сняты, одна база процентилей, пятак = общепит в 500 м, динамика = показанный рост, аренда $/м² × площадь).
// Изменено 20.12 (аудит): у ячеек Чиланзара в топе нет ≥ 5 объявлений OLX со своими координатами в 1 км — фильтр ≤ $700 их не отсеивает,
// они подписаны «Нет данных об аренде» (раньше C01400 отсеивала медиана по «куче» без геокода).
// Изменено 20.12 (QA данных, п. 1–11): «Жители рядом» = жители в 1,5 км (дасиметрия по жилью), а не застройка; точки Overture почищены
// (уверенность ≥ 0,5, дубли, разнородные кучи, переразметка); конкуренция при тонком покрытии нейтральна; аренда без объявлений рядом —
// медиана района ($20/м² × 60 м² = $1 200 > $700 → выдача без фильтра, relaxed); EVOS больше не подменяет квадрат C01395. Веса не трогали.
import { describe, expect, it } from "vitest";
import { EVOS_PLACE_ID, measurementDemoEvos, places, shortlistCoffeeChilonzor } from "./index";

describe("docs/08 §3 control values", () => {
  it("coffee / Chilonzor shortlist", () => {
    const ps = shortlistCoffeeChilonzor.response.places;
    expect(ps.map((p) => [places.find((d) => d.placeId === p.placeId)?.cellId, p.score])).toEqual([
      ["C01465", 76], ["C01464", 75], ["C01400", 75], ["C01399", 74],
    ]);
    expect(ps.every((p) => p.reason.endsWith("Аренда — оценка по району."))).toBe(true);
  });

  it("EVOS card", () => {
    const evos = places.find((p) => p.placeId === EVOS_PLACE_ID)!;
    const facts = evos.sections.flatMap((s) => s.facts);
    const residents = facts.find((f) => f.label.startsWith("Жители в 500"))!;
    expect(residents.approx).toBe(true);
    expect(evos.score).toBe(70);
    expect(Number(residents.value)).toBeGreaterThan(1000);
    expect(facts.map((f) => [f.label, f.value])).toEqual(expect.arrayContaining([
      ["Общепит в 500 м", 9], ["Банкоматы в 500 м", 32], ["Камеры МВД в 500 м", 8],
      ["Ставка аренды, медиана района", 20],
    ]));
  });

  it("demo measurement", () => {
    expect(measurementDemoEvos.demo).toBe(true);
    const sum = measurementDemoEvos.hourly.weekday.reduce<number>((a, b) => a + (b ?? 0), 0);
    expect(sum).toBe(9840);
  });
});
