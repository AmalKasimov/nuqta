import { describe, expect, it } from "vitest";
import { CameraUpload } from "@nuqta/contracts";
import { measurementFromWindows, scheduledMeasurement } from "@nuqta/measure";
import { WINDOW_MS, type CamLog } from "./log";
import { closedWindows } from "./windows";

const T = Date.UTC(2026, 11, 23, 5, 0); // 10:00 в Ташкенте
const log = (over: Partial<CamLog> = {}): CamLog => ({ id: "a", m: "ms", start: T, last: T, door: false, rows: { [T]: [12, 0, 0, WINDOW_MS] }, ...over });

describe("camera log to measurement windows", () => {
  it("sends only closed windows of this measurement", () => {
    expect(closedWindows([log()], "ms", T + WINDOW_MS - 1, 9)).toEqual([]);
    expect(closedWindows([log({ m: "other" }), log({ m: undefined })], "ms", T + WINDOW_MS, 9)).toEqual([]);
    const windows = closedWindows([log()], "ms", T + WINDOW_MS, 9);
    expect(CameraUpload.safeParse({ cameraId: "web-1", demo: false, windows }).success).toBe(true);
    expect(windows).toMatchObject([{ ts: "2026-12-23T05:00:00Z", coveredPct: 100, counts: [{ id: "sidewalk", count: 12 }] }]);
  });
  it("two counts of one window are not summed: the longer one wins", () => {
    const short = log({ id: "b", rows: { [T]: [5, 0, 0, 60_000] } });
    expect(closedWindows([log(), short], "ms", T + WINDOW_MS, 9)[0]!.counts[0]!.count).toBe(12);
    expect(closedWindows([short, log()], "ms", T + WINDOW_MS, 9)[0]!.counts[0]!.count).toBe(12);
  });
  it("car models reach the report, cars of a losing count do not", () => {
    const mine = log({ cars: { [T]: { "Chevrolet Cobalt": 90, "BYD Song Plus DM-i": 30, other: 40 } } });
    const short = log({ id: "b", rows: { [T]: [5, 0, 0, 60_000] }, cars: { [T]: { "Kia K5": 500 } } });
    const windows = closedWindows([mine, short], "ms", T + WINDOW_MS, 9);
    expect(CameraUpload.safeParse({ cameraId: "web-1", demo: false, windows }).success).toBe(true);
    const base = scheduledMeasurement({ measurementId: "ms", placeTitle: "x", days: 3, from: "2026-12-23", to: "2026-12-25", asOf: "2026-12-23" });
    const m = measurementFromWindows(base, windows, false);
    expect(m.cars).toEqual([{ model: "Cobalt", share: 0.75 }, { model: "BYD Song Plus DM-i", share: 0.25 }]);
    expect(m.incomeIndex).toBeNull(); // цены BYD в справочнике нет
  });
  it("at the door only passers make the flow, entrants are not added", () => {
    const rows = Object.fromEntries([0, 1, 2].map((i) => [T + i * WINDOW_MS, [40, 6, 4, WINDOW_MS]])) as CamLog["rows"];
    const windows = closedWindows([log({ door: true, rows })], "ms", T + 3 * WINDOW_MS, 9);
    const base = scheduledMeasurement({ measurementId: "ms", placeTitle: "x", days: 3, from: "2026-12-23", to: "2026-12-25", asOf: "2026-12-23" });
    expect(measurementFromWindows(base, windows, false).hourly.weekday[3]).toBe(160);
  });
});
