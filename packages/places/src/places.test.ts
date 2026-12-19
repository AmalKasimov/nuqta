import { describe, expect, it } from "vitest";
import { PlaceDetail, PlaceTeaser } from "@nuqta/contracts";
import { shortlist } from "@nuqta/score";
import { buildPlace, buildShortlist, passportFacts, pointPlaceId, resolvePlace } from "./build";
import { loadWorld } from "./node";

const w = loadWorld();

describe("places builder", () => {
  it("without rent filter equals pure @nuqta/score ranking", () => {
    const b = buildShortlist(w, { format: "coffee", districts: ["Chilonzor"] })!;
    const pure = shortlist(w.cells.map((c) => ({ ...c, rentUsd: null })), { format: "coffee", districts: ["Chilonzor"] });
    expect(b.entries.map((e) => [e.cellId, e.score])).toEqual(pure.map((e) => [e.cellId, e.score]));
  });

  it("titles are landmarks, never a raw cell id; unique in a shortlist", () => {
    for (const format of ["coffee", "lavash", "pharmacy", "minimarket"] as const) {
      for (const lang of ["ru", "uz"] as const) {
        const b = buildShortlist(w, { format, districts: ["Yunusobod"] }, lang)!;
        b.places.forEach((p) => PlaceTeaser.parse(p));
        expect(b.places.every((p) => !/C\d{5}/.test(p.title))).toBe(true);
        expect(new Set(b.places.map((p) => p.title)).size).toBe(b.places.length);
      }
    }
  });

  it("EVOS: residents in thousands (approx), food/ATMs/cameras within 500 m, 4 formats sorted", () => {
    const p = PlaceDetail.parse(buildPlace(w, "evos-chilanzar", "coffee", "ru"));
    const facts = p.sections.flatMap((s) => s.facts);
    const residents = facts.find((f) => f.label === "Жители в 500 м")!;
    expect(residents.approx).toBe(true);
    expect(Number(residents.value)).toBeGreaterThan(3000);
    expect(p.formats.map((f) => f.score)).toEqual([...p.formats.map((f) => f.score)].sort((a, b) => b - a));
    expect(p.formats).toHaveLength(4);
    expect(p.measurement?.measurementId).toBe("ms-demo-evos-7d");
  });

  it("uz renders the same numbers with other labels", () => {
    const ru = buildPlace(w, "cell-C01331", "lavash", "ru")!, uz = buildPlace(w, "cell-C01331", "lavash", "uz")!;
    const vals = (p: PlaceDetail) => p.sections.flatMap((s) => s.facts.map((f) => f.value));
    expect(vals(uz)).toEqual(vals(ru));
    expect(uz.verdict).not.toBe(ru.verdict);
  });

  it("rent filter: unknown rent passes with a note; impossible filter relaxes", () => {
    const b = buildShortlist(w, { format: "coffee", districts: ["Chilonzor"], rentMaxUsd: 1 }, "ru")!;
    expect(b.places.length).toBeGreaterThanOrEqual(3);
    if (b.relaxed) expect(b.relaxed.rentMaxUsd).toBe(1);
    else expect(b.places.every((p) => p.reason.includes("Аренда рядом неизвестна"))).toBe(true);
  });

  it("point places and passports", () => {
    const id = pointPlaceId(41.2794, 69.198);
    expect(resolvePlace(w, id)?.cellId).toBe("C01395");
    PlaceDetail.parse(buildPlace(w, id, "pharmacy", "uz"));
    expect(passportFacts(w, 41.2794, 69.198, "ru")!.formats).toHaveLength(4);
    expect(resolvePlace(w, "cell-NOPE")).toBeNull();
  });
});
