import { describe, expect, it } from "vitest";
import { NBSP, NNBSP } from "@nuqta/ui-kit/src/format";
import { formatAsOf, formatDayMonth, formatFactValue, formatLongDate, formatPrice, shortSource, startDateOptions, toIsoDay } from "./format";

const src = { id: "s", name: "S", asOf: "2026" };

describe("place format", () => {
  it("факт: приблизительное число с разделителем и единицей", () => {
    expect(formatFactValue({ value: 12330, unit: "чел.", approx: true }, "ru")).toBe(`≈12${NNBSP}330${NBSP}чел.`);
    expect(formatFactValue({ value: 48, unit: "%" }, "ru")).toBe("48%");
    expect(formatFactValue({ value: "18–19" }, "ru")).toBe("18–19");
    expect(formatFactValue({ value: 2.53, unit: "млн сум/мес" }, "ru")).toBe(`2,53${NBSP}млн сум/мес`);
  });
  it("цена в $ — префиксом", () => {
    expect(formatPrice({ label: "Цена", value: 249, unit: "$", source: src }, "ru")).toBe("$249");
  });
  it("даты старта считаются от сегодня: завтра, послезавтра, ближайший понедельник позже", () => {
    const now = new Date(2026, 11, 20); // воскресенье
    const o = startDateOptions(now);
    expect(o.map((x) => x.date)).toEqual(["2026-12-21", "2026-12-22", "2026-12-28"]);
    expect(toIsoDay(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
  it("короткий источник: имя до запятой/скобки и год", () => {
    expect(shortSource("SIAT, зарплата МСБ", "2025")).toBe("SIAT · 2025");
    expect(shortSource("Дасиметрия Nuqta (SIAT 246 × здания Overture)", "2026-12-20")).toBe("Дасиметрия Nuqta · 2026");
  });
  it("uz даты — своими названиями месяцев (в ICU их нет: «2026 M12 20»)", () => {
    expect(formatLongDate("2026-12-20", "uz")).toBe("20-dekabr 2026-yil");
    expect(formatDayMonth("2026-12-21", "uz")).toBe("21-dekabr");
    expect(formatAsOf("2026-01", "uz")).toBe("yanvar 2026");
    expect(formatDayMonth("2026-03-08", "ru")).toBe(`8${NBSP}марта`);
    expect(formatLongDate("2026-12-20", "uz")).not.toMatch(/M12/);
  });
});
