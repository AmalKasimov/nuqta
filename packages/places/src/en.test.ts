import { describe, expect, it } from "vitest";
import { parseReason } from "./band";
import { landmarkText, toEnglish } from "./i18n";
import { buildPlace, buildShortlist } from "./index";
import { loadWorld } from "./node";

const CYR = /\p{Script=Cyrillic}/u;
const world = loadWorld();

describe("english", () => {
  for (const format of ["coffee", "lavash", "pharmacy", "minimarket"] as const) {
    it(`${format}: shortlist and place cards have no Russian text`, () => {
      for (const district of ["Chilonzor", "Yunusobod", "Mirobod"]) {
        const s = buildShortlist(world, { format, districts: [district] }, "en");
        expect(s).not.toBeNull();
        for (const p of s!.places) {
          expect(JSON.stringify(p)).not.toMatch(CYR);
          expect(parseReason(p.reason, "en")).not.toBeNull();
          const d = buildPlace(world, p.placeId, format, "en")!;
          for (const x of [d.title, d.areaLine, d.verdict, ...d.components.map((c) => c.label), ...d.sections.flatMap((q) => [q.title, ...q.facts.flatMap((f) => [f.label, f.unit ?? "", f.tag?.text ?? "", f.source.name])])]) {
            if (CYR.test(String(x))) expect.soft(x).toBe("no Russian");
          }
          expect(d.score).toBe(buildPlace(world, p.placeId, format, "ru")!.score);
        }
      }
    });
  }
  it("landmarks: generic words translated, names transliterated", () => {
    expect(landmarkText("Частная клиника Gatling Med", "en")).toBe("Private clinic Gatling Med");
    expect(landmarkText("Turon Bank (ЦРУ)", "en")).toBe("Turon Bank");
    expect(toEnglish("Самарканд Дарваза")).toBe("Samarkand Darvaza");
  });
});
