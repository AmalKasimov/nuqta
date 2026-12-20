import { afterEach, describe, expect, it, vi } from "vitest";
import { DataError } from "./data/errors";
import { isCalendarDate, offeredDays, tashkentToday, validateOrder } from "./measure-order";

const at = new Date("2026-12-20T20:30:00Z"); // в Ташкенте уже 21.12, 01:30
const codeOf = (f: () => void) => {
  try { f(); return "ok"; } catch (e) { return e instanceof DataError ? e.code : "other"; }
};

describe("measure order validation", () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it("calendar dates", () => {
    expect(isCalendarDate("2028-02-29")).toBe(true);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2026-02-30")).toBe(false);
    expect(isCalendarDate("2026-04-31")).toBe(false);
    expect(isCalendarDate("2026-1-01")).toBe(false);
  });

  it("today is the Tashkent date", () => {
    expect(tashkentToday(at)).toBe("2026-12-21");
    expect(codeOf(() => validateOrder({ placeId: "x", days: 7, startDate: "2026-12-20" }, at))).toBe("bad_date");
    expect(codeOf(() => validateOrder({ placeId: "x", days: 7, startDate: "2026-12-21" }, at))).toBe("ok");
  });

  it("1 day is not on sale with or without SALES_BOT (аудит 20.12, п. 15)", () => {
    vi.stubEnv("SALES_BOT", "");
    expect(offeredDays()).not.toContain(1);
    expect(codeOf(() => validateOrder({ placeId: "x", days: 1, startDate: "2026-12-22" }, at))).toBe("min_days");
    vi.stubEnv("SALES_BOT", "1");
    expect(offeredDays()).not.toContain(1);
    expect(codeOf(() => validateOrder({ placeId: "x", days: 1, startDate: "2026-12-22" }, at))).toBe("min_days");
  });
});
