import { describe, expect, it } from "vitest";
import { PLACE_DICT } from "./i18n";
import { parseReason, scoreBand } from "./band";

describe("scoreBand", () => {
  it("пороги вердикта", () => {
    expect(scoreBand(70)).toBe("strong");
    expect(scoreBand(69)).toBe("ok");
    expect(scoreBand(55)).toBe("ok");
    expect(scoreBand(54)).toBe("weak");
  });
});

describe("parseReason", () => {
  for (const lang of ["ru", "uz"] as const) {
    it(`разбирает шаблон reason.top (${lang})`, () => {
      const d = PLACE_DICT[lang];
      const base = d.reason.top("Дневной поток", 87, "Пятак (общепит рядом)", 97);
      const r = parseReason(`${base} ${d.reason.rentUnknown}`, lang);
      expect(r?.factors.map((f) => f.value)).toEqual([87, 97]);
      expect(r?.factors[0].label).toBe("Дневной поток");
      expect(r?.factors[1].label.toLowerCase()).toBe("пятак (общепит рядом)");
      expect(r?.rest).toBe(d.reason.rentUnknown);
    });
  }
  it("чужой текст — null", () => expect(parseReason("Просто текст.", "ru")).toBeNull());
});
