import { describe, expect, it } from "vitest";
import en from "../../messages/en/platform.json";
import ru from "../../messages/ru/platform.json";
import uz from "../../messages/uz/platform.json";
import { diagnose, type Diagnosis, type Outlet } from "./diagnose";
import { PLAN_STEPS, report } from "./report";

const o = (passers: number, entered: number, checks: number, more: Partial<Outlet> = {}): Outlet => ({ passers, entered, checks, ...more });
const make = (a: Outlet, b: Outlet) => report(diagnose(a, b) as Diagnosis, a, b);

describe("report", () => {
  it("names the step that lags and leaves the others alone", () => {
    const r = make(o(4500, 135, 90), o(4836, 318, 206));
    expect(r.plan).toBe("entry");
    expect(r.rows.map((x) => x.mark)).toEqual(["same", "lags", "same"]);
    expect(r.rows.map((x) => x.weak.people)).toEqual([4500, 135, 90]);
    expect([r.passers, r.door]).toEqual([null, null]);
  });
  it("shows the counts corrected by the hand check", () => {
    const c = { camera: 250, hand: 300 }, door = { camera: 20, hand: 24 };
    const r = make(o(3000, 75, 50, { check: c, door }), o(3000, 200, 130, { check: c, door }));
    expect(r.rows[0]!.weak.people).toBe(3600);
    expect(r.rows[1]!.weak.people).toBe(90);
    expect(r.rows[2]!.weak.people).toBe(50);
    expect(r.door).toEqual([door, door]);
    expect(r.passers).toEqual([c, c]);
  });
  it("does not judge entry or purchase while the door is unchecked", () => {
    const c = { camera: 280, hand: 300 };
    const r = make(o(3000, 60, 40, { check: c }), o(3000, 200, 130, { check: c }));
    expect(r.plan).toBe("unchecked");
    expect(r.rows.map((x) => x.mark)).toEqual(["same", "check", "check"]);
  });
  it("says when the weak outlet does better at a step", () => {
    const r = make(o(1000, 200, 100), o(4000, 200, 100));
    expect(r.plan).toBe("passers");
    expect(r.rows[1]!.mark).toBe("ahead");
  });
  it("no difference gives no change to make", () => expect(make(o(3000, 150, 100), o(3000, 150, 100)).plan).toBe("none"));
  it("every plan has all its steps in all languages", () => {
    for (const m of [ru, uz, en]) {
      const plan = (JSON.parse(JSON.stringify(m)).platform ?? m).diagnose.report.plan as Record<string, Record<string, string>>;
      for (const [k, n] of Object.entries(PLAN_STEPS)) expect(Object.keys(plan[k]!)).toEqual(Array.from({ length: n }, (_, i) => String(i + 1)));
    }
  });
});
