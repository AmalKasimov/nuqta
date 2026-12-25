import { describe, expect, it } from "vitest";
import { WINDOW_MS, keepLog, logCsv, logFrame, logRows, observedMs, parseLogs, startLog } from "./log";

const T = Date.UTC(2026, 11, 23, 5, 0);
const none = { people: 0, entered: 0, left: 0 };
const run = (log: ReturnType<typeof startLog>, from: number, seconds: number) => {
  for (let s = 1; s <= seconds; s++) logFrame(log, from + s * 1000, none);
};

describe("camera log", () => {
  it("splits counts by quarter hour and keeps an empty window as zero", () => {
    const log = startLog("a", T + WINDOW_MS - 60_000, true);
    run(log, log.start, 59);
    logFrame(log, T + WINDOW_MS - 500, { people: 3, entered: 1, left: 0 });
    run(log, T + WINDOW_MS, 899);
    expect(logRows(log).map((r) => [r.ts, r.people, r.entered])).toEqual([[T, 3, 1], [T + WINDOW_MS, 0, 0]]);
    expect(logRows(log)[1]!.minutes).toBeCloseTo(15, 0);
  });
  it("time without frames is not observed", () => {
    const log = startLog("a", T, true);
    run(log, T, 60);
    logFrame(log, T + 10 * 60_000, none);
    expect(observedMs(log)).toBe(60_000);
  });
  it("the table has the columns of the manual count", () => {
    const log = startLog("a", T, true);
    run(log, T, 60);
    logFrame(log, T + 61_000, { people: 12, entered: 2, left: 1 });
    expect(logCsv(log)).toBe("ts_15m,people,minutes_observed,entered,left\n2026-12-23T05:00:00.000Z,12,1,2,1\n");
    expect(logCsv({ ...log, door: false })).toBe("ts_15m,people,minutes_observed\n2026-12-23T05:00:00.000Z,12,1\n");
  });
  it("setup scraps are dropped, a real count survives a reload", () => {
    const scrap = startLog("s", T, true);
    run(scrap, T, 20);
    const real = startLog("r", T, true);
    run(real, T, 90);
    const list = keepLog(keepLog([], scrap), real);
    expect(parseLogs(JSON.stringify(list))).toEqual([real]);
    expect(keepLog(list, real)).toHaveLength(1);
    const withCars = { ...real, cars: { [T]: { "Chevrolet Cobalt": 2, other: 1 } } };
    expect(parseLogs(JSON.stringify([withCars]))).toEqual([withCars]);
    expect(parseLogs(JSON.stringify([{ ...real, cars: { [T]: { Cobalt: "2" } } }]))).toEqual([]);
    expect(parseLogs("{broken")).toEqual([]);
    expect(parseLogs('[{"id":"x","rows":{"1":[1]}}]')).toEqual([]);
  });
});
