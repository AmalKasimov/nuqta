import { describe, expect, it } from "vitest";
import { CameraWindow, MeasurementDetail } from "@nuqta/contracts";
import { incomeIndexOf, liveStatus, measurementFromWindows, renderMeasurement, scheduledMeasurement, windowInOrder } from "./index";

const base = scheduledMeasurement({ measurementId: "m", placeTitle: "P", placeId: "p", days: 7, from: "2026-12-21", to: "2026-12-27", asOf: "2026-12-20" });
/** Окно по ташкентскому времени: дата, час, четверть. */
const win = (date: string, hour: number, q: number, people: number, over: Partial<CameraWindow> = {}): CameraWindow => CameraWindow.parse({
  ts: new Date(Date.parse(`${date}T00:00:00Z`) + (hour - 5) * 3_600_000 + q * 900_000).toISOString().replace(".000Z", "Z"),
  cameraOk: true, coveredPct: 100, framesPct: 100, fps: 6, people: [], cars: [],
  counts: [
    { id: "sidewalk", class: "person", direction: "left", count: people, dwellP50: null, dwellP90: null },
    { id: "sidewalk", class: "car", direction: "left", count: 500, dwellP50: null, dwellP90: null },
    { id: "road", class: "person", direction: "left", count: people * 3, dwellP50: null, dwellP90: null },
  ],
  ...over,
});
const day = (date: string, people: number) => Array.from({ length: 17 }, (_, h) => [0, 1, 2, 3].map((q) => win(date, 7 + h, q, h === 11 ? people * 2 : people))).flat();

describe("окна камеры → замер", () => {
  it("будни и выходные отдельно, среднее по дням, час по Ташкенту, одна линия", () => {
    const m = measurementFromWindows(base, [...day("2026-12-21", 10), ...day("2026-12-22", 20), ...day("2026-12-26", 5)], false);
    expect(m.hourly.weekday[0]).toBe(60); // (40 + 80) / 2, без машин и без второй линии
    expect(m.hourly.weekend[0]).toBe(20);
    const d = MeasurementDetail.parse(renderMeasurement(m, "ru"));
    expect(d.kpis[0]!.value).toBe(60 * 18);
    expect(d.kpis[2]!.value).toBe("18–19");
    expect(d.verdict).toContain("на 67% меньше");
    expect(d.demo).toBe(false);
    expect(d.kpis[0]!.source).toMatchObject({ id: "nuqta-camera", name: "Замер Nuqta у двери" });
  });

  it("два часа данных — поток по часам есть, «людей в день», пика и вывода нет", () => {
    const d = renderMeasurement(measurementFromWindows(base, day("2026-12-21", 10).slice(0, 8), false), "ru");
    expect(d.hourly.weekday.slice(0, 3)).toEqual([40, 40, null]);
    expect(d.kpis[0]!.value).toBe("—");
    expect(d.kpis[2]!.value).toBe("—");
    expect(d.verdict).toBeUndefined();
  });

  it("плохие и неполные окна не занижают поток: три годных из четырёх — оценка часа, два — нет данных", () => {
    const h = (q: number, over = {}) => win("2026-12-21", 9, q, 10, over);
    const three = measurementFromWindows(base, [h(0), h(1), h(2), h(3, { cameraOk: false, counts: [] })], false);
    expect(three.hourly.weekday[2]).toBe(40);
    expect(three.cameraOkPct).toBe(75);
    expect(measurementFromWindows(base, [h(0), h(1), h(2, { coveredPct: 40 }), h(3, { coveredPct: 10 })], false).hourly.weekday[2]).toBeNull();
  });

  it("марки, возраст и пол — только когда распознано достаточно; «неизвестно» в доли не идёт", () => {
    const few = measurementFromWindows(base, [win("2026-12-21", 9, 0, 10, { cars: [{ model: "other", state: "passing", count: 900 }], people: [{ ageBand: "unknown", gender: "unknown", count: 900 }] })], false);
    expect(few).toMatchObject({ cars: [], audience: [], womenShare: null });
    const many = measurementFromWindows(base, [win("2026-12-21", 9, 0, 10, {
      cars: [{ model: "Cobalt", state: "passing", count: 75 }, { model: "Damas", state: "parked", count: 25 }, { model: "other", state: "passing", count: 50 }],
      people: [{ ageBand: "25-44", gender: "f", count: 60 }, { ageBand: "15-24", gender: "m", count: 40 }, { ageBand: "unknown", gender: "unknown", count: 500 }],
    })], false);
    expect(many.cars[0]).toEqual({ model: "Cobalt", share: 0.75 });
    expect(incomeIndexOf(many.cars)).toBe(0.91);
    const mixed = measurementFromWindows(base, [win("2026-12-21", 9, 0, 10, { cars: [{ model: "Chevrolet Cobalt", state: "passing", count: 60 }, { model: "Cobalt", state: "passing", count: 35 }, { model: "Kia K5", state: "passing", count: 5 }] })], false);
    expect(mixed.cars).toEqual([{ model: "Cobalt", share: 0.95 }, { model: "Kia K5", share: 0.05 }]);
    expect(incomeIndexOf(mixed.cars)).toBe(1.06);
    expect(many.womenShare).toBe(0.6);
    expect(many.audience.find((a) => a.ageBand === "25-44")!.share).toBe(0.6);
  });

  it("индекс дохода: дорогие машины не тяжелее трёх Cobalt, без цен у десятой части машин индекса нет", () => {
    expect(incomeIndexOf([{ model: "Tahoe", share: 0.5 }, { model: "Cobalt", share: 0.5 }])).toBe(2);
    expect(incomeIndexOf([{ model: "Cobalt", share: 0.95 }, { model: "BMW X5", share: 0.05 }])).toBe(1);
    expect(incomeIndexOf([{ model: "Cobalt", share: 0.85 }, { model: "BMW X5", share: 0.15 }])).toBeNull();
    expect(incomeIndexOf([])).toBeNull();
  });

  it("обрыв связи виден в доле рабочего времени камеры", () => {
    expect(measurementFromWindows(base, [win("2026-12-21", 9, 0, 1), win("2026-12-21", 9, 3, 1)], false).cameraOkPct).toBe(50);
  });

  it("статус: идёт → не на связи → готов", () => {
    const m = measurementFromWindows(base, [win("2026-12-21", 9, 0, 1)], false); // окно до 09:15 = 04:15 UTC
    const at = (s: string) => liveStatus(m, Date.parse(s));
    expect(at("2026-12-21T04:40:00Z")).toBe("running");
    expect(at("2026-12-21T05:30:00Z")).toBe("offline");
    expect(at("2026-12-27T18:59:00Z")).toBe("offline");
    expect(at("2026-12-27T19:00:00Z")).toBe("done"); // полночь по Ташкенту
    expect(liveStatus(base, Date.parse("2027-01-01T00:00:00Z"))).toBe("scheduled");
  });

  it("окна вне дат заказа и из будущего не берём", () => {
    const now = Date.parse("2026-12-22T00:00:00Z");
    expect(windowInOrder("2026-12-20T18:45:00Z", base, now)).toBe(false); // 23:45 20 декабря
    expect(windowInOrder("2026-12-20T19:00:00Z", base, now)).toBe(true); // 00:00 21 декабря
    expect(windowInOrder("2026-12-23T04:00:00Z", base, now)).toBe(false);
  });
});
