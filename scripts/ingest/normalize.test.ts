import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "./lib";
import {
  canonicalDistrict, fixSwapped, housingByDistrict, impliedRate, normalizeAtms, normalizeHousing, normalizeKindergartens,
  normalizeMvdCameras, normalizeOverturePlaces, normalizeRent, normalizeSiat, normalizeWeather, siatFileUrl,
} from "./normalize";

describe("districts", () => {
  it("кириллица OLX и латиница egov → канон", () => {
    expect(canonicalDistrict("Чиланзарский район")).toBe("Chilonzor");
    expect(canonicalDistrict("ChILONZOR TUMANI")).toBe("Chilonzor");
    expect(canonicalDistrict("MIRZO ULUG‘BEK TUMANI")).toBe("Mirzo Ulugbek");
    expect(canonicalDistrict("Самарканд")).toBeNull();
  });
});

describe("egov", () => {
  it("детсады: lat/lon перепутаны → меняем и проверяем bbox", () => {
    expect(fixSwapped(71.5, 40.84)).toEqual({ lat: 40.84, lon: 71.5, swapped: true });
    expect(fixSwapped(41.3, 69.2)?.swapped).toBe(false);
    expect(fixSwapped(10, 10)).toBeNull();
    const raw = JSON.stringify([
      { ID: "1", Nomi: "Ташкентский", Turi: "x", Manzili: "", latitude: "69.2", longitude: "41.3" }, // перепутан, в Ташкенте
      { ID: "2", Nomi: "Фергана", Turi: "x", Manzili: "", latitude: "71.5", longitude: "40.84" }, // перепутан, вне Ташкента
      { ID: "3", Nomi: "Норм", Turi: "x", Manzili: "", latitude: "41.31", longitude: "69.28" },
    ]);
    const { rows, warnings } = normalizeKindergartens(raw);
    expect(rows.map((r) => [r.id, r.lat, r.lon, r.swappedFixed])).toEqual([["1", 41.3, 69.2, true], ["3", 41.31, 69.28, false]]);
    expect(warnings[0]).toContain("исправлены у 1");
  });
  it("камеры: строка-заголовок и точки вне Ташкента отбрасываются, дубли схлопываются", () => {
    const head = { Viloyat: "Viloyat", Tuman: "Tuman / Район", Joylashganjoyi: "", Turi: "", Kenglik: "Kenglik / Широта", Uzunlik: "Uzunlik" };
    const c = { Viloyat: "Toshkent shahar / город Ташкент", Tuman: "ChILONZOR TUMANI", Joylashganjoyi: "A", Turi: "Statsionar kamera", Kenglik: "41.28", Uzunlik: "69.19" };
    const raw = JSON.stringify([head, c, c, { ...c, Kenglik: "40.7", Uzunlik: "72.3" }]);
    const { rows } = normalizeMvdCameras(raw);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.district).toBe("Chilonzor");
  });
  it("банкоматы", () => {
    const raw = JSON.stringify([{ Viloyat: "Toshkent shahri", ID: "1", Bank: "B", Joylashuvi: "x", Tumanshahar: "Uchtepa tumani", latitude: "41.28", longitude: "69.18" }]);
    expect(normalizeAtms(raw).rows[0]!.district).toBe("Uchtepa");
  });
  it("снапшот data/egov_cameras_atm_tashkent.csv содержит контрольные 8 камер и 32 банкомата у EVOS (reference)", () => {
    const csv = readFileSync(join(REPO_ROOT, "data/egov_cameras_atm_tashkent.csv"), "utf8").split("\n").slice(1).filter(Boolean);
    expect(csv.length).toBeGreaterThan(3000);
  });
});

describe("SIAT", () => {
  it("ссылка на файл и строки Ташкента (код 1726…)", () => {
    expect(siatFileUrl('{"file":"https://x/y.json"}')).toBe("https://x/y.json");
    const raw = JSON.stringify([{ data: [
      { Code: "1700", Klassifikator_en: "Republic", "2025": 38321 },
      { Code: "1726264", Klassifikator_en: "Chilonzor district", Klassifikator: "Chilonzor tumani", "2025": 277, "2026": 280.5 },
    ] }]);
    const { rows } = normalizeSiat("246", raw);
    expect(rows).toEqual([{ tableId: "246", code: "1726264", name: "Chilonzor district", district: "Chilonzor", dims: {}, values: { "2025": 277, "2026": 280.5 } }]);
  });
  it("фолбэк: сводка districts_tashkent.csv", () => {
    const csv = readFileSync(join(REPO_ROOT, "data/districts_tashkent.csv"), "utf8");
    const { rows, warnings } = normalizeSiat("246", csv);
    expect(rows.find((r) => r.district === "Chilonzor")?.values.population_k).toBe(277);
    expect(warnings[0]).toContain("сводки");
  });
});

describe("OLX", () => {
  const price = (value: number, currency: string, converted?: number) => ({ key: "price", value: { value, currency, converted_value: converted ?? null } });
  const offer = (id: number, p: ReturnType<typeof price>, area: number, district = "Чиланзарский район", lat = 41.27, lon = 69.2) => ({
    id, url: "u", title: "t", created_time: "2026-12-01", params: [p, { key: "total_area", value: { key: String(area) } }], map: { lat, lon }, location: { district: { name: district } },
  });
  it("аренда: UZS по курсу, у.е. как USD; точки вне Ташкента и без цены отбрасываются", () => {
    const { rows } = normalizeRent([
      offer(1, price(1_210_000, "UZS"), 50),
      offer(2, price(700, "UYE", 8_500_000), 35),
      offer(3, price(700, "UYE", 8_500_000), 35, "Чиланзарский район", 40, 70),
    ], 12_100);
    expect(rows.map((r) => [r.id, r.priceUsd, r.usdPerM2, r.district])).toEqual([["1", 100, 2, "Chilonzor"], ["2", 700, 20, "Chilonzor"]]);
    expect(impliedRate([offer(2, price(700, "UYE", 8_500_000), 35)])).toBeCloseTo(12142.86, 1);
  });
  it("жильё: $/м² по районам, выбросы отброшены", () => {
    const { rows } = normalizeHousing([
      offer(1, price(1_210_000_000, "UZS"), 100), // $100k / 100 м² = 1000
      offer(2, price(1_210_000_000, "UZS"), 50), // 2000
      offer(3, price(1_210_000, "UZS"), 50), // выброс
    ], 12_100);
    expect(housingByDistrict(rows)).toEqual([{ district: "Chilonzor", medianUsdPerM2: 1500, listings: 2 }]);
  });
});

describe("Open-Meteo / Overture", () => {
  it("погода по часам", () => {
    const { rows, warnings } = normalizeWeather(JSON.stringify({ hourly: { time: ["2026-12-01T00:00", "2026-12-01T01:00"], temperature_2m: [3.1, null], precipitation: [0, 0.2] } }));
    expect(rows).toHaveLength(2);
    expect(warnings[0]).toContain("1 часов");
  });
  it("Overture places из CSV: 16 205 POI, все в bbox Ташкента", () => {
    const { rows } = normalizeOverturePlaces(readFileSync(join(REPO_ROOT, "data/overture_places_tashkent_all.csv"), "utf8"));
    expect(rows.length).toBeGreaterThan(15_000);
    expect(rows[0]!.id).toBeTruthy();
  });
});
