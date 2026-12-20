import { describe, expect, it } from "vitest";
import { PlaceDetail, PlaceTeaser } from "@nuqta/contracts";
import { shortlist } from "@nuqta/score";
import { buildPlace, buildShortlist, passportFacts, pointPlaceId, resolvePlace } from "./build";
import { loadWorld } from "./node";

const w = loadWorld();

describe("places builder", () => {
  it("without rent filter equals pure @nuqta/score ranking", () => {
    const b = buildShortlist(w, { format: "coffee", districts: ["Chilonzor"] })!;
    const pure = shortlist(w.cells.map((c) => ({ ...c, rentUsdM2: null })), { format: "coffee", districts: ["Chilonzor"] });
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

  it("rent filter: no rent info passes labelled «Нет данных об аренде», below places known to fit; known over budget is dropped (QA 20.12, п. 4)", () => {
    // Учтепа: в районе < 15 объявлений — оценки по району нет.
    const b = buildShortlist(w, { format: "coffee", districts: ["Uchtepa"], rentMaxUsd: 1 }, "ru")!;
    expect(b.places.length).toBeGreaterThanOrEqual(3);
    expect(b.relaxed).toBeUndefined();
    expect(b.places.every((p) => p.reason.includes("Нет данных об аренде."))).toBe(true);
    for (const e of b.entries) expect(w.cellById.get(e.cellId)!.rentUsdM2).toBeNull();
    // без фильтра подписи нет
    expect(buildShortlist(w, { format: "coffee", districts: ["Uchtepa"] }, "ru")!.places.some((p) => p.reason.includes("аренд"))).toBe(false);
    // с бюджетом, куда влезают ставки: известные (объявления или оценка района) — выше неизвестных
    const all = buildShortlist(w, { format: "coffee", rentMaxUsd: 100_000 }, "ru")!;
    const known = all.entries.map((e) => w.cellById.get(e.cellId)!.rentUsdM2 != null);
    expect(known.indexOf(false) === -1 || known.slice(known.indexOf(false)).every((k) => !k)).toBe(true);
  });

  it("district median (n ≥ 15) is the estimate where < 5 ads within 1 km; reason says «оценка по району»", () => {
    const est = w.cells.filter((c) => c.district === "Chilonzor" && c.rentEstimated);
    expect(est.length).toBeGreaterThan(0);
    for (const c of est) expect(c.rentUsdM2).toBe(w.rentMarket!.snapshot.districts.Chilonzor!.medianUsdM2);
    const b = buildShortlist(w, { format: "coffee", districts: ["Chilonzor"], rentMaxUsd: 2000 }, "ru")!;
    expect(b.relaxed).toBeUndefined();
    for (const [i, e] of b.entries.entries()) {
      if (e.reasonInputs.rentEstimated) expect(b.places[i]!.reason.endsWith("Аренда — оценка по району.")).toBe(true);
    }
  });

  it("rent filter uses $/m² × area: Chilonzor cells with data pass or fail by rate × 60 m² (or areaM2)", () => {
    const known = w.cells.filter((c) => c.district === "Chilonzor" && c.rentUsdM2 != null);
    expect(known.length).toBeGreaterThan(0);
    const cheap = Math.min(...known.map((c) => c.rentUsdM2!));
    const b = buildShortlist(w, { format: "coffee", districts: ["Chilonzor"], rentMaxUsd: Math.ceil(cheap * 60) }, "ru")!;
    if (!b.relaxed) {
      for (const e of b.entries) {
        const r = w.cellById.get(e.cellId)!.rentUsdM2;
        if (r != null) expect(r * 60).toBeLessThanOrEqual(Math.ceil(cheap * 60));
      }
    }
    const fit = known.filter((c) => c.rentUsdM2! * 60 <= Math.ceil(cheap * 60));
    expect(fit.length).toBeGreaterThan(0);
  });

  it("cluster tag and pyatak tag come from the score's own numbers (audit 20.12, item 13)", () => {
    for (const id of ["cell-C01404", "cell-C01405", "cell-C01469", "evos-chilanzar", "cell-C01400"]) {
      const p = buildPlace(w, id, "coffee", "ru")!;
      const facts = p.sections.find((s) => s.key === "nearby")!.facts;
      const comp = p.components.find((c) => c.key === "competition")!.value;
      const tagged = facts.find((f) => f.label.includes("с учётом расстояния"))!;
      // weighted > 8 → насыщен (компонента < 100), ≥ 4 → кластер есть (компонента ≥ 50), иначе слабый (< 50)
      if (tagged.tag!.tone === "good") expect(comp).toBeGreaterThanOrEqual(50);
      else expect(comp).toBeLessThan(100);
      if (Number(tagged.value) < 4) expect(tagged.tag!.text).toMatch(/слаб|нет/);
      const food = facts.find((f) => f.label === "Общепит в 500 м")!;
      const pyatak = p.components.find((c) => c.key === "pyatak")!.value;
      if (food.tag?.tone === "good") expect(pyatak).toBeGreaterThanOrEqual(70);
      if (food.tag?.tone === "bad") expect(pyatak).toBeLessThanOrEqual(30);
    }
  });

  it("pinned door (EVOS): card facts, score and formats are computed from the same point", () => {
    const p = buildPlace(w, "evos-chilanzar", "coffee", "ru")!;
    expect(p.formats.find((f) => f.format === "coffee")!.score).toBe(p.score);
    const b = buildShortlist(w, { format: "coffee", near: { lat: 41.27941, lon: 69.19804, radiusM: 300 } }, "ru")!;
    const evos = b.places.find((x) => x.placeId === "evos-chilanzar");
    if (evos) expect(evos.score).toBe(p.score);
  });

  it("Yangi Toshkent: no imputed district wage shown as official (audit 20.12, item 14)", () => {
    const yt = w.cells.find((c) => c.district === "Yangi Toshkent")!;
    for (const lang of ["ru", "uz"] as const) {
      const p = PlaceDetail.parse(buildPlace(w, `cell-${yt.id}`, "coffee", lang));
      const wage = p.sections.find((s) => s.key === "money")!.facts[0]!;
      expect(wage.value).toBe(lang === "ru" ? "нет данных" : "ma'lumot yo'q");
      expect(wage.unit).toBeUndefined();
      expect(p.sections.some((s) => s.key === "district")).toBe(false);
      expect(p.components.find((c) => c.key === "wealth")!.value).toBe(50);
      expect(p.components.find((c) => c.key === "momentum")!.value).toBe(50);
    }
  });

  it("point places and passports", () => {
    const id = pointPlaceId(41.2794, 69.198);
    expect(resolvePlace(w, id)?.cellId).toBe("C01395");
    PlaceDetail.parse(buildPlace(w, id, "pharmacy", "uz"));
    expect(passportFacts(w, 41.2794, 69.198, "ru")!.formats).toHaveLength(4);
    expect(resolvePlace(w, "cell-NOPE")).toBeNull();
  });
});
