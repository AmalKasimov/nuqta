// QA 20.12 (данные и оценка), п. 1–11: проверки на живом «мире» из data/.
import { describe, expect, it } from "vitest";
import { PlaceDetail } from "@nuqta/contracts";
import { scoreCell } from "@nuqta/score";
import { TAG_BAD, TAG_GOOD, buildPlace, buildShortlist, cellLandmarks, foodTagCuts, junkLandmark, resolvePlace } from "./build";
import { scoreBand } from "./band";
import { landmarkText, pluralRu, toUzLatin, uzApostrophe } from "./i18n";
import { loadWorld } from "./node";
import { cleanPois, recategorize } from "./poiclean";

const w = loadWorld();
const FORMATS = ["coffee", "lavash", "pharmacy", "minimarket"] as const;
const DISTRICTS = [...new Set(w.cells.map((c) => c.district))];
const sample = w.cells.filter((_, i) => i % 23 === 0);

describe("п. 1: «Жители рядом» — жители в 1,5 км, а не застройка", () => {
  it("raw компоненты = жители в 1,5 км из той же дасиметрии, что факт карточки", () => {
    const c = w.cellById.get("C01401")!;
    expect(c.components.coffee.resident.raw).toBe(w.cellResidents.get("C01401"));
    expect(c.components.coffee.resident.source.id).toBe("nuqta-dasymetric");
    expect(c.components.coffee.resident.rawUnit).toBe("жителей в 1,5 км");
  });
  it("промзоны Чиланзара (C00898–C00900, Winiron Oil Industry) больше не в топе минимаркетов", () => {
    const top = buildShortlist(w, { format: "minimarket", districts: ["Chilonzor"] })!.entries.map((e) => e.cellId);
    for (const id of ["C00898", "C00899", "C00900"]) expect(top).not.toContain(id);
  });
});

describe("п. 2: конкуренты при тонком покрытии — неизвестны", () => {
  it("мало точек вокруг → known = false, компонента 50, метка «мало данных о конкурентах», не «мало конкурентов»", () => {
    const thin = w.cells.find((c) => c.components.pharmacy.competition.known === false && !c.noData)!;
    expect(thin.components.pharmacy.competition.percentile).toBe(50);
    const p = buildPlace(w, `cell-${thin.id}`, "pharmacy", "ru")!;
    const tagged = p.sections.find((s) => s.key === "nearby")!.facts.find((f) => f.label.startsWith("Индекс"))!;
    expect(tagged.tag).toEqual({ text: "мало данных о конкурентах", tone: "neutral" });
  });
  it("нет конкурентов при хорошем покрытии — 100 (равные значения не делят ранг пополам)", () => {
    const zero = w.cells.filter((c) => c.components.minimarket.competition.known && c.components.minimarket.competition.raw === 0);
    expect(zero.length).toBeGreaterThan(0);
    for (const c of zero) expect(c.components.minimarket.competition.percentile).toBe(100);
  });
  it("порог покрытия = 1 / доля формата: аптек мало — известна конкуренция в немногих ячейках", () => {
    const known = (f: (typeof FORMATS)[number]) => w.cells.filter((c) => c.components[f].competition.known).length;
    expect(known("pharmacy")).toBeLessThan(known("minimarket"));
    expect(known("minimarket")).toBeLessThan(w.cells.length);
  });
});

describe("п. 3, 10: метки и вердикт — из той же компоненты и полосы оценки", () => {
  it("метка конкуренции: хорошо ⇔ компонента ≥ 70, плохо ⇔ ≤ 30; «рискованно» не рядом с сильной оценкой", () => {
    for (const c of sample) for (const f of FORMATS) {
      const p = buildPlace(w, `cell-${c.id}`, f, "ru")!;
      const v = p.components.find((x) => x.key === "competition")!.value;
      const tag = p.sections.find((s) => s.key === "nearby")!.facts.find((x) => x.label.startsWith("Индекс"))!.tag!;
      if (tag.tone === "good") expect(v).toBeGreaterThanOrEqual(TAG_GOOD);
      if (tag.tone === "bad") expect(v).toBeLessThanOrEqual(TAG_BAD);
      if (/насыщен/.test(tag.text)) expect(v).toBeLessThan(TAG_GOOD);
      if (/рискованно/.test(p.verdict)) expect(scoreBand(p.score)).not.toBe("strong");
    }
  });
  it("склонение: 1 конкурент, 3 конкурента, 34 конкурента, 36 конкурентов, 11 конкурентов", () => {
    const f = ["конкурент", "конкурента", "конкурентов"] as const;
    expect([1, 3, 34, 36, 11, 21].map((n) => pluralRu(n, f))).toEqual(["конкурент", "конкурента", "конкурента", "конкурентов", "конкурентов", "конкурент"]);
  });
  it("взвешенное число соседей подписано как индекс; список конкурентов без повторов", () => {
    for (const c of sample.slice(0, 20)) {
      const p = buildPlace(w, `cell-${c.id}`, "coffee", "ru")!;
      for (const s of p.sections) {
        const names = (s.list ?? []).filter((x) => !x.url).map((x) => x.name);
        expect(new Set(names).size).toBe(names.length);
      }
      expect(p.sections.find((s) => s.key === "nearby")!.facts[1]!.label.startsWith("Индекс:")).toBe(true);
    }
  });
});

describe("п. 5: Yangi Toshkent без данных", () => {
  it("ячейки без жителей и без точек в 500 м не попадают в шорт-листы; карточка — «нет данных» и условный вердикт", () => {
    const nod = w.cells.filter((c) => c.noData);
    expect(nod.length).toBeGreaterThan(0);
    for (const f of FORMATS) {
      const b = buildShortlist(w, { format: f, districts: ["Yangi Toshkent"] });
      for (const e of b?.entries ?? []) expect(w.cellById.get(e.cellId)!.noData).toBeFalsy();
    }
    const p = PlaceDetail.parse(buildPlace(w, `cell-${nod[0]!.id}`, "coffee", "ru"));
    expect(p.sections[0]!.facts[0]).toMatchObject({ label: "Жители в 500 м", value: "нет данных" });
    expect(p.verdict).toMatch(/Мало данных/);
  });
});

describe("п. 6, 9: одно имя на место, на языке карточки", () => {
  it("заголовок в шорт-листе = заголовок карточки, уникален в выдаче; в uz нет кириллицы", () => {
    for (const d of DISTRICTS) for (const lang of ["ru", "uz"] as const) {
      const b = buildShortlist(w, { format: "coffee", districts: [d] }, lang);
      if (!b) continue;
      expect(new Set(b.places.map((p) => p.title)).size).toBe(b.places.length);
      for (const p of b.places) {
        expect(buildPlace(w, p.placeId, "coffee", lang)!.title).toBe(p.title);
        if (lang === "uz") expect(p.title).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
  });
  it("C01394: одно имя и в карточке, и в любом шорт-листе", () => {
    const card = buildPlace(w, "cell-C01394", "coffee", "ru")!.title;
    expect(cellLandmarks(w).has("C01394")).toBe(true);
    for (const f of FORMATS) {
      const b = buildShortlist(w, { format: f, near: { lat: 41.2794, lon: 69.1935, radiusM: 600 } })!;
      const t = b.places.find((p) => p.placeId === "cell-C01394");
      if (t) expect(t.title).toBe(card);
    }
  });
  it("вид названий: скобки с кириллицей в uz убираются, остальное в латиницу; ru — кавычки у русского названия", () => {
    expect(landmarkText("Turon Bank (ЦРУ)", "uz")).toBe("Turon Bank");
    expect(landmarkText("Supermarket ( Бывший Qutpiniso)", "uz")).toBe("Supermarket");
    expect(landmarkText("Частная клиника Gatling Med", "uz")).toBe("Chastnaya klinika Gatling Med");
    expect(landmarkText("Частная клиника Gatling Med", "ru")).toBe("«Частная клиника Gatling Med»");
    expect(landmarkText("ТЦ Integro", "ru")).toBe("ТЦ Integro");
    expect(landmarkText("EVOS", "ru")).toBe("EVOS");
    expect(toUzLatin("Ўзбекистон Миллий университети")).toBe("Oʻzbekiston Milliy universiteti");
    expect(toUzLatin("Ешлар")).toBe("Yeshlar");
    expect(uzApostrophe("Mirzo Ulug'bek")).toBe("Mirzo Ulugʻbek");
  });
  it("мусорные ориентиры: район, «by Sergeli», сайт, адрес", () => {
    for (const n of ["Bektemir", "NailRoom by Sergeli", "mediofarm.tj", "Bakinka.uz Ул. Шота Руставели 104"]) expect(junkLandmark(n)).toBe(true);
    for (const n of ["Korzinka Kohnur", "Scopus Mall", "Ramada Encore by Wyndham Tashkent"]) expect(junkLandmark(n)).toBe(false);
  });
  it("строка района — полная: «Чиланзарский р-н, Ташкент» / «Mirzo Ulugʻbek tumani, Toshkent»", () => {
    expect(buildPlace(w, "cell-C01400", "coffee", "ru")!.areaLine).toBe("Чиланзарский р-н, Ташкент");
    const mu = w.cells.find((c) => c.district === "Mirzo Ulugbek")!;
    expect(buildPlace(w, `cell-${mu.id}`, "coffee", "uz")!.areaLine).toBe("Mirzo Ulugʻbek tumani, Toshkent");
  });
});

describe("п. 7: чистка точек", () => {
  const P = (name: string, cat: string, conf = 0.9, lat = 41.3, lon = 69.25) => ({ name, cat, conf, lat, lon });
  it("одноимённые в 100 м сливаются, CJK и низкая уверенность снимаются, разнородная куча снимается", () => {
    const r = cleanPois([
      P("My Club - Chill&Play", "cafe", 0.7), P("My Club - Chill&Play", "cafe", 0.73, 41.3003),
      P("タシュケント駅", "train_station"), P("Low", "cafe", 0.3),
      ...["a", "b", "c", "d", "e"].map((x, i) => P(x, ["cafe", "bank_or_credit_union", "hotel", "park", "cafe"][i]!, 0.9, 41.31, 69.3)),
      P("Far same", "cafe", 0.9, 41.30), P("Far same", "cafe", 0.9, 41.31),
    ]);
    expect(r.stats).toMatchObject({ cjk: 1, lowConf: 1, mixedPiles: 1, mixedPilePois: 5, merged: 1 });
    expect(r.pois.map((p) => p.name).sort()).toEqual(["Far same", "Far same", "My Club - Chill&Play"]);
    expect(r.pois.find((p) => p.name.startsWith("My Club"))!.conf).toBe(0.73);
  });
  it("переразметка: торты и мороженое — не фастфуд, игровые клубы и цветы — не кофейни, аптечные сети — аптеки, заводы — не офисы", () => {
    expect(recategorize(P("Adia Cake", "casual_eatery"))).toBe("dessert_shop");
    expect(recategorize(P("Moscow Ice Cream", "casual_eatery"))).toBe("dessert_shop");
    expect(recategorize(P("TIGER game Club", "cafe"))).toBe("arcade");
    expect(recategorize(P("Pandora True Hookah", "cafe"))).toBe("lounge");
    expect(recategorize(P("Gulmarket - Цветочный магазин в Ташкенте", "cafe"))).toBe("flowers_and_gifts_store");
    expect(recategorize(P("SANRÉMO Coffee & Lounge", "coffee_shop"))).toBe("coffee_shop");
    expect(recategorize(P("Сеть Аптек +03", "food_and_beverage_store"))).toBe("pharmacy_and_drug_store");
    expect(recategorize(P("Alanga Boiler System", "corporate_or_business_office"))).toBe("manufacturer");
    expect(recategorize(P("Tashkent Plast Polimer", "corporate_or_business_office"))).toBe("manufacturer");
    expect(recategorize(P("Tashkent Institute of Textile and Light Industry", "corporate_or_business_office"))).toBe("corporate_or_business_office");
  });
  it("в мире после чистки: нет точек с уверенностью < 0,5 и CJK", () => {
    const all = w.pois.within(41.3, 69.27, 30_000).map((x) => x.item);
    expect(all.every((p) => p.conf >= 0.5)).toBe(true);
    expect(all.some((p) => /[\u3040-\u30ff]/.test(p.name))).toBe(false);
    expect(w.poiClean.output).toBe(all.length);
  });
});

describe("п. 8: EVOS и квадрат C01395 — разные места, карта = шорт-лист", () => {
  it("cell-C01395 — квадрат, не EVOS; его оценка = оценка ячейки на карте", () => {
    const ref = resolvePlace(w, "cell-C01395")!;
    expect(ref.placeId).toBe("cell-C01395");
    expect(ref.pinned).toBeUndefined();
    for (const f of FORMATS) expect(buildPlace(w, "cell-C01395", f, "ru")!.score).toBe(scoreCell(w.cellById.get("C01395")!, f).score);
    const b = buildShortlist(w, { format: "coffee", near: { lat: 41.27941, lon: 69.19804, radiusM: 300 } })!;
    expect(b.places.some((p) => p.placeId === "evos-chilanzar")).toBe(false);
  });
});

describe("п. 11: метка «много/мало общепита» — по квартилям города", () => {
  it("пороги — квартили числа точек общепита в 500 м среди ячеек с общепитом", () => {
    const cuts = foodTagCuts(w);
    const xs = w.cells.map((c) => c.components.coffee.pyatak.raw ?? 0).filter((x) => x > 0);
    expect(xs.filter((x) => x <= cuts.weak).length / xs.length).toBeGreaterThanOrEqual(0.25);
    expect(xs.filter((x) => x >= cuts.strong).length / xs.length).toBeGreaterThanOrEqual(0.25);
    expect(xs.filter((x) => x > cuts.strong).length / xs.length).toBeLessThan(0.25);
  });
});
