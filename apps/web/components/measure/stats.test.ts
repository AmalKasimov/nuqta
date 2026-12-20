import { describe, expect, it } from "vitest";
import { factText, gapHours, measurementDay, mergedSeries, peakIndex, quietIndex, weekdayVsWeekend } from "./stats";

const src = { id: "s", name: "n", asOf: "2026" };
describe("measure stats", () => {
  it("peak and quiet ignore null hours", () => {
    const s = [5, null, 9, 1, null];
    expect(peakIndex(s)).toBe(2);
    expect(quietIndex(s)).toBe(3);
    expect(peakIndex([null, null])).toBeNull();
  });
  it("merged keeps null only where both are null", () => {
    expect(mergedSeries({ weekday: [1, null, null], weekend: [2, 3, null] })).toEqual([3, 3, null]);
  });
  it("weekday vs weekend percent from day sums", () => {
    expect(weekdayVsWeekend({ weekday: [138], weekend: [100] })).toEqual({ stronger: "weekday", pct: 38 });
    expect(weekdayVsWeekend({ weekday: [50], weekend: [100] })).toEqual({ stronger: "weekend", pct: 100 });
    expect(weekdayVsWeekend({ weekday: [null], weekend: [1] })).toBeNull();
  });
  it("fact text", () => {
    expect(factText({ label: "x", value: 9840, unit: "чел./день", approx: true, source: src })).toBe("≈9\u202f840 чел./день");
    expect(factText({ label: "x", value: 14, unit: "%", source: src })).toBe("14%");
    expect(factText({ label: "x", value: 0.92, approx: true, source: src })).toBe("≈0,92");
  });
  it("measurement day is clamped", () => {
    expect(measurementDay("2026-12-19", 7, new Date("2026-12-20T12:00:00"))).toBe(2);
    expect(measurementDay("2026-12-30", 7, new Date("2026-12-20T12:00:00"))).toBe(1);
    expect(measurementDay("2026-12-01", 7, new Date("2026-12-20T12:00:00"))).toBe(7);
  });
  it("часы без данных — только внутри измеренных сегментов", () => {
    expect(gapHours({ weekday: [1, null, 3], weekend: [null, null, null] })).toBe(1);
    expect(gapHours({ weekday: [1, 2, 3], weekend: [4, null, 6] })).toBe(1);
  });
});
