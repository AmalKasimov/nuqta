import { describe, expect, it } from "vitest";
import { breakeven, fromHash, parseNum, toHash, toInput, type CalcForm, type CalcInput } from "./breakeven";

const base: CalcInput = { check: 35_000, costPct: 35, taxPct: 4, rent: 8_000_000, staff: 12_000_000, other: 3_500_000, daysOpen: 30 };

describe("breakeven", () => {
  it("matches the hand calculation", () => {
    // 35 000 × 0,61 = 21 350; 23 500 000 / 21 350 / 30 = 36,69 → 37
    expect(breakeven({ ...base, passers: 1500 })).toMatchObject({ perCheck: 21_350, checksPerDay: 37, own: null });
    expect(breakeven({ ...base, passers: 1500 })!.needShare).toBeCloseTo(0.02467, 4);
  });
  it("an exact result is not rounded up by a binary tail", () => {
    // 10 000 × 0,7 × 30 = 210 000; 8 400 000 / 210 000 = 40
    expect(breakeven({ check: 10_000, costPct: 30, taxPct: 0, rent: 8_400_000, staff: 0, other: 0, daysOpen: 30 })!.checksPerDay).toBe(40);
  });
  it("shows what a rent rise does", () => {
    // (12 + 15,5) млн / 640 500 = 42,93; (16 + 15,5) млн / 640 500 = 49,18
    expect(breakeven(base)!.rentUp).toEqual([{ x: 1.5, checksPerDay: 43 }, { x: 2, checksPerDay: 50 }]);
  });
  it("compares with the owner's working outlet", () => {
    // 60 / 2000 = 3%; 1 900 × 3% = 57, осторожно 39,9 ≥ 36,69
    const r = breakeven({ ...base, passers: 1900, ownChecks: 60, ownPassers: 2000 })!.own!;
    expect(r).toMatchObject({ expected: 57, cautious: 39, verdict: "holds" });
    // 39,9 × 640 500 − 15 500 000 = 10 055 950 → 10,0 млн
    expect(r.maxRent).toBe(10_000_000);
  });
  it("thin margin and failure are told apart", () => {
    expect(breakeven({ ...base, passers: 1500, ownChecks: 60, ownPassers: 2000 })!.own!.verdict).toBe("thin");
    expect(breakeven({ ...base, passers: 900, ownChecks: 60, ownPassers: 2000 })!.own!.verdict).toBe("fails");
  });
  it("the rent ceiling itself still holds, one step above does not", () => {
    const own = { ...base, passers: 1900, ownChecks: 60, ownPassers: 2000 };
    const max = breakeven(own)!.own!.maxRent;
    expect(breakeven({ ...own, rent: max })!.own!.verdict).toBe("holds");
    expect(breakeven({ ...own, rent: max + 100_000 })!.own!.verdict).toBe("thin");
  });
  it("the ceiling is zero, never negative", () => {
    expect(breakeven({ ...base, passers: 100, ownChecks: 60, ownPassers: 2000 })!.own!.maxRent).toBe(0);
  });
  it("gives no number when inputs make no sense", () => {
    for (const bad of [{ check: 0 }, { costPct: 97 }, { rent: NaN }, { daysOpen: 32 }, { staff: -1 }]) expect(breakeven({ ...base, ...bad })).toBeNull();
    // чеков больше, чем прохожих, — ошибка ввода
    expect(breakeven({ ...base, passers: 900, ownChecks: 60, ownPassers: 50 })!.own).toBeNull();
  });
});

describe("form and link", () => {
  const f: CalcForm = { check: "35 000", costPct: "32,5", taxPct: "1", rent: "8000000", staff: "0", other: "0", daysOpen: "30", passers: "", ownChecks: "", ownPassers: "" };
  it("reads numbers the way people type them", () => {
    expect([parseNum("35 000"), parseNum("2,5"), parseNum(""), parseNum("abc"), parseNum("-5")]).toEqual([35_000, 2.5, null, null, null]);
  });
  it("a shared link restores the same calculation", () => {
    const back = fromHash(toHash(f))!;
    expect(breakeven(toInput(back))).toEqual(breakeven(toInput(f)));
  });
  it("a broken link is ignored", () => {
    for (const h of ["", "#c=1_2", "#c=<script>", "#c=1.2.3_1_1_1_1_1_1___"]) expect(fromHash(h)).toBeNull();
  });
});
