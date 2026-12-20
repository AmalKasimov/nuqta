import { describe, expect, it } from "vitest";
import { MeasureOption, MeasurementDetail } from "@nuqta/contracts";
import { EVOS_DEMO, KATORTOL_DEMO, measureOptions, measurementSummary, renderMeasurement, scheduledMeasurement, syntheticMeasurement } from "./index";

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

  it("options carry prices 49/129/249/690", () => {
    const o = measureOptions("uz").map((x) => MeasureOption.parse(x));
    expect(o.map((x) => x.price.value)).toEqual([49, 129, 249, 690]);
  });
});

describe("вывод замера и место", () => {
  it("вердикт из пика и разницы будни/выходные, индекс дохода — фразой, placeId проходит насквозь", () => {
    const r = renderMeasurement(EVOS_DEMO, "ru");
    expect(r.placeId).toBe("evos-chilanzar");
    // будни 9 840, выходные 7 120 → на 28% меньше; пик 18–19
    expect(r.verdict).toBe("Пик с 18 до 19, в выходные людей на 28% меньше, чем в будни");
    expect(r.incomeText).toMatch(/эконом/); // 0.92 < 0.95
    expect(renderMeasurement(EVOS_DEMO, "uz").verdict).toMatch(/18–19.*28%/);
  });
  it("заказанный замер без данных — без вердикта и вывода по доходу", () => {
    const r = renderMeasurement(scheduledMeasurement({ measurementId: "x", placeTitle: "T", placeId: "p", days: 1, from: "2026-12-21", to: "2026-12-21", asOf: "2026-12-20" }));
    expect(r.verdict).toBeUndefined();
    expect(r.incomeText).toBeUndefined();
    expect(r.placeId).toBe("p");
  });
});
