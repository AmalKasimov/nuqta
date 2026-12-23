import { describe, expect, it } from "vitest";
import { finish, mark, observedMs, parseTallies, people, perHour, resume, startTally, tick, toCsv, undo, upsert, windows, type Tally } from "./tally";

const at = (hhmmss: string) => Date.parse(`2027-01-15T${hhmmss}Z`);
const run = (from: string, to: string, marks: [string, number][] = []): Tally =>
  finish(marks.reduce((t, [ts, n]) => mark(t, at(ts), n), startTally("a", "ул. Катартал, 12", at(from))), at(to));

describe("manual tally", () => {
  it("puts people on the camera's quarter-hour grid", () => {
    const t = run("13:10:00", "13:40:00", [["13:14:59", 1], ["13:15:00", 2], ["13:29:59", 3], ["13:30:00", 4]]);
    expect(windows(t)).toEqual([
      { ts: "2027-01-15T13:00:00.000Z", people: 1, minutes: 5 },
      { ts: "2027-01-15T13:15:00.000Z", people: 5, minutes: 15 },
      { ts: "2027-01-15T13:30:00.000Z", people: 4, minutes: 10 },
    ]);
  });
  it("an empty quarter is zero people, not a gap", () => {
    expect(windows(run("13:00:00", "13:30:00")).map((w) => [w.people, w.minutes])).toEqual([[0, 15], [0, 15]]);
  });
  it("time with the screen closed is not observation", () => {
    let t = tick(startTally("a", "x", at("13:00:00")), at("13:05:00"));
    t = finish(resume(t, at("13:50:00")), at("14:00:00"));
    expect(observedMs(t)).toBe(15 * 60_000);
    expect(windows(t).map((w) => [w.ts.slice(11, 16), w.minutes])).toEqual([["13:00", 5], ["13:45", 10]]);
  });
  it("undo removes the last tap, a finished tally is frozen", () => {
    const t = undo(mark(mark(startTally("a", "x", 0), 1, 1), 2, 3));
    expect(people(t)).toBe(1);
    const done = finish(t, 10);
    expect([people(mark(done, 11, 1)), people(undo(done)), observedMs(tick(done, 99))]).toEqual([1, 1, 10]);
  });
  it("hourly pace appears only after a full quarter of watching", () => {
    expect(perHour(run("13:00:00", "13:14:59", [["13:01:00", 5]]))).toBeNull();
    expect(perHour(run("13:00:00", "13:30:00", [["13:01:00", 50]]))).toBe(100);
  });
  it("exports rows the camera file can be joined to", () => {
    expect(toCsv(run("13:00:00", "13:15:00", [["13:01:00", 2]]))).toBe("ts_15m,people,minutes_observed\n2027-01-15T13:00:00.000Z,2,15\n");
  });
  it("storage: keeps the newest, drops broken records", () => {
    const a = run("13:00:00", "13:15:00");
    expect(upsert([a, { ...a, id: "b" }], { ...a, place: "new" }).map((t) => [t.id, t.place])).toEqual([["a", "new"], ["b", "ул. Катартал, 12"]]);
    expect(parseTallies(JSON.stringify([a, { id: 1 }, null]))).toEqual([a]);
    expect(parseTallies("{oops")).toEqual([]);
  });
});
