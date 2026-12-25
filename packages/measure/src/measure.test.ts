import { describe, expect, it } from "vitest";
import { MeasureOption, MeasurementDetail } from "@nuqta/contracts";
import {
  EVOS_DEMO, KATORTOL_DEMO, MEASURE_TARIFFS, MIN_DAYS, MIN_SENIOR_SHARE, PRICING_AS_OF, USD_RATE_UZS, ageShares, measureOptions, measurementSummary, renderMeasurement,
  scheduledMeasurement, syntheticMeasurement,
} from "./index";

describe("measure", () => {
  it("EVOS demo = docs/08 §3: weekday sum 9 840, peak 18–19, demo", () => {
    const d = MeasurementDetail.parse(renderMeasurement(EVOS_DEMO, "ru"));
    expect(d.demo).toBe(true);
    expect(d.hourly.weekday.reduce<number>((a, b) => a + (b ?? 0), 0)).toBe(9840);
    expect(d.kpis[0]!.value).toBe(9840);
    expect(d.kpis[2]!.value).toBe("18–19");
    expect(d.quality.hoursNoData).toBe(0);
  });

  it("uz labels differ from ru, numbers identical", () => {
    const ru = renderMeasurement(EVOS_DEMO, "ru"), uz = renderMeasurement(EVOS_DEMO, "uz");
    expect(uz.kpis.map((k) => k.value)).toEqual(ru.kpis.map((k) => k.value));
    expect(uz.kpis[0]!.label).not.toBe(ru.kpis[0]!.label);
    expect(uz.cars.some((c) => c.model === "boshqa")).toBe(true);
  });

  it("synthetic is deterministic, valid, sums consistent, weekend absent for 1 weekday", () => {
    const a = syntheticMeasurement({ measurementId: "x", placeTitle: "P", days: 7, from: "2026-12-21" });
    expect(syntheticMeasurement({ measurementId: "x", placeTitle: "P", days: 7, from: "2026-12-21" })).toEqual(a);
    expect(a.cars.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 5);
    MeasurementDetail.parse(renderMeasurement(a, "uz"));
    const one = renderMeasurement(syntheticMeasurement({ measurementId: "y", placeTitle: "P", days: 1, from: "2026-12-21" }), "ru");
    expect(one.hourly.weekend.every((v) => v === null)).toBe(true);
    expect(one.quality.hoursNoData).toBe(17);
    expect(measurementSummary(one).passersWeekend).toBeUndefined();
    expect(KATORTOL_DEMO.demo).toBe(true);
  });

  it("scheduled: no invented numbers, hoursNoData = null hours", () => {
    const s = renderMeasurement(scheduledMeasurement({ measurementId: "s", placeTitle: "P", days: 3, from: "2026-12-21", to: "2026-12-23", asOf: "2026-12-20" }), "ru");
    expect(s.quality.hoursNoData).toBe(34);
    expect(s.kpis.every((k) => k.value === "—")).toBe(true);
    expect(s.kpis[0]!.source.id).toBe("nuqta-measurement-pending");
  });

  it("один прайс (аудит 20.12, п. 15): $ = сумы / курс ЦБ, только 3 / 7 / 30 дней", () => {
    const o = measureOptions("uz").map((x) => MeasureOption.parse(x));
    expect(o.map((x) => x.days)).toEqual([3, 7, 30]);
    expect(o.every((x) => x.days >= MIN_DAYS)).toBe(true);
    // 490 000 / 12 118,67 = 40,4; 790 000 → 65,2; 1 990 000 → 164,2
    expect(o.map((x) => x.price.value)).toEqual([40, 65, 164]);
    expect(o.map((x) => x.price.value)).toEqual(MEASURE_TARIFFS.map((t) => Math.round(t.priceUzs / USD_RATE_UZS)));
    expect(o[0]!.price.source.asOf).toBe(PRICING_AS_OF);
  });

  it("синтетика: доля 65+ никогда не отрицательна, сумма долей = 1", () => {
    expect(ageShares(0.99, 0.99, 0.99).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1 - MIN_SENIOR_SHARE + 1e-9);
    expect(ageShares(0, 0, 0)).toEqual([0.2, 0.4, 0.18]);
    for (let i = 0; i < 3000; i++) {
      const a = syntheticMeasurement({ measurementId: `ms-${i}`, placeTitle: "x", days: 7, from: "2026-12-08" }).audience;
      expect(a.every((x) => x.share >= 0)).toBe(true);
      expect(a.reduce((s, x) => s + x.share, 0)).toBeCloseTo(1, 6);
    }
  });
});

describe("вывод замера и место", () => {
  it("вердикт из пика и разницы будни/выходные, индекс дохода — фразой, placeId проходит насквозь", () => {
    const r = renderMeasurement(EVOS_DEMO, "ru");
    expect(r.placeId).toBe("evos-chilanzar");
    // будни 9 840, выходные 7 120 → на 28% меньше; пик 18–19
    expect(r.verdict).toBe("Пик с 18 до 19, в выходные людей на 28% меньше, чем в будни");
    expect(r.incomeIndex.value).toBe(0.89);
    expect(r.incomeText).toMatch(/эконом/); // 0.89 < 0.95
    expect(renderMeasurement(EVOS_DEMO, "uz").verdict).toMatch(/18–19.*28%/);
  });
  it("заказанный замер без данных — без вердикта и вывода по доходу", () => {
    const r = renderMeasurement(scheduledMeasurement({ measurementId: "x", placeTitle: "T", placeId: "p", days: 1, from: "2026-12-21", to: "2026-12-21", asOf: "2026-12-20" }));
    expect(r.verdict).toBeUndefined();
    expect(r.incomeText).toBeUndefined();
    expect(r.placeId).toBe("p");
  });
});
