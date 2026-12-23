import { describe, expect, it } from "vitest";
import { startTally, enter, mark, resume, tick, toCsv, finish } from "@/lib/tally/tally";
import { compare, readTables, total, type Table } from "./tables";

const CAM = "ts_15m,people,minutes_observed,entered,left\n";
const HAND = "ts_15m,people,minutes_observed,entered\n";
const q = (n: number) => new Date(Date.UTC(2026, 11, 23, 5, n * 15)).toISOString();
const ok = (x: ReturnType<typeof readTables>) => x as Table;

describe("count tables", () => {
  it("compares only windows both watched in full", () => {
    const cam = ok(readTables([`${CAM}${q(0)},40,15,4,3\n${q(1)},50,15,5,5\n${q(2)},10,6,1,0\n${q(3)},30,15,2,2\n`], "camera"));
    const hand = ok(readTables([`${HAND}${q(0)},55,15,5\n${q(1)},20,7,2\n${q(2)},25,15,3\n`], "hand"));
    expect(compare(cam, hand)).toEqual({ windows: 1, camera: 40, hand: 55, entered: { camera: 4, hand: 5 } });
    expect(total(cam)).toEqual({ people: 130, entered: 12, minutes: 51 });
  });
  it("two parts of one quarter add up, the same file twice is refused", () => {
    const a = `${CAM}${q(0)},10,6,1,0\n`, b = `${CAM}${q(0)},12,8.5,2,1\n`;
    expect(ok(readTables([a, b], "camera")).rows).toEqual([{ ts: Date.parse(q(0)), people: 22, entered: 3, minutes: 14.5 }]);
    const full = `${CAM}${q(0)},10,15,1,0\n`;
    expect(readTables([full, full], "camera")).toBe("twice");
  });
  it("tells the two kinds of tables apart", () => {
    expect(readTables([`ts_15m,people,minutes_observed\n${q(0)},10,15\n`], "camera")).toBe("needDoor");
    expect(readTables([`${CAM}${q(0)},10,15,1,0\n`], "hand")).toBe("notHand");
    for (const bad of ["", "a,b\n1,2", CAM, `${CAM}${q(0)},x,15,1,0`, `${CAM}${q(0)},,15,1,0`, `${CAM}oops,1,15,1,0`, `${CAM}${q(0)},-1,15,1,0`]) expect(readTables([bad], "camera")).toBe("badTable");
  });
  it("reads the file the hand counter really writes", () => {
    const t0 = Date.parse(q(0));
    let t = startTally("a", "", t0);
    t = tick(enter(mark(t, t0 + 60_000, 3), t0 + 120_000), t0 + 15 * 60_000);
    t = finish(resume(t, t0 + 30 * 60_000), t0 + 45 * 60_000);
    const x = ok(readTables([toCsv(t)], "hand"));
    expect(x.hasEntered).toBe(true);
    expect(x.rows.map((r) => [r.people, r.entered, r.minutes])).toEqual([[4, 1, 15], [0, 0, 15]]);
  });
  it("without marked entrants there is nothing to compare at the door", () => {
    const cam = ok(readTables([`${CAM}${q(0)},40,15,4,3`], "camera"));
    expect(compare(cam, ok(readTables([`ts_15m,people,minutes_observed\r\n${q(0)},50,15\r\n`], "hand"))).entered).toBeNull();
  });
});
