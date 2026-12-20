import { describe, expect, it } from "vitest";
import { buildStreets, matchStreets, parseAddress, type StreetRow } from "./address";
import { streetGeocoder, streetSuggest } from "./geocode";

// Срез справочника OSM: улица и её переулки, тупик, старое название у другой улицы.
const ROWS: StreetRow[] = [
  ["Qatortol ko'chasi", 41.281, 69.198, ["Катартал улица", "Katartal Street"]],
  ["Qatortol 1-ko'chasi", 41.2886, 69.2133, ["1-я улица Катартал"]],
  ["Qatortol 2-ko'chasi", 41.2879, 69.2121, ["2-я улица Катартал", "Katartal 2nd Street"]],
  ["Qatortol 1-o'tish ko'chasi", 41.29, 69.21, ["1-й проезд Катартал"]],
  ["Muqimiy ko'chasi", 41.28, 69.25, ["улица Мукими"]],
  ["Shota Rustaveli ko'chasi", 41.29, 69.26, ["улица Шота Руставели"], ["Мукими"]],
  ["Farhod ko'chasi", 41.3, 69.18, ["Фарходская улица"]],
];
const HOUSES = {
  "Qatortol 2-ko'chasi": [["38a", 41.28775, 69.21207]],
  "Qatortol ko'chasi": [["12", 41.2805, 69.199], ["60", 41.27, 69.19]],
  "Shota Rustaveli ko'chasi": [["120", 41.27, 69.26]],
} as Record<string, [string, number, number][]>;
const streets = buildStreets(ROWS);
const noNet = (() => { throw new Error("no network in tests"); }) as unknown as typeof fetch;
const geo = streetGeocoder({ streets: () => streets, houses: () => HOUSES, fetchFn: noNet });

describe("parseAddress", () => {
  it("дом отдельно от улицы, номер переулка", () => {
    expect(parseAddress("2-я улица Катартал, 38 А")).toMatchObject({ lane: 2, house: "38А", kind: "main" });
    expect(parseAddress("Qatortol 1-o'tish ko'chasi 5")).toMatchObject({ lane: 1, house: "5", kind: "pass" });
  });
});

describe("matchStreets", () => {
  it("русское имя, узбекское, опечатка", () => {
    const top = (q: string) => matchStreets(streets, parseAddress(q))[0]?.street.name;
    expect(top("2-я улица Катартал 38А")).toBe("Qatortol 2-ko'chasi");
    expect(top("Qatortol 2-ko'chasi 38a")).toBe("Qatortol 2-ko'chasi");
    expect(top("катарта 10")).toBe("Qatortol ko'chasi");
    expect(top("ул. Фархадская 3")).toBe("Farhod ko'chasi");
  });
  it("старое название не перебивает текущее", () => {
    expect(matchStreets(streets, parseAddress("Мукими 7"))[0]?.street.name).toBe("Muqimiy ko'chasi");
  });
});

describe("streetGeocoder (без сети)", () => {
  it("находит дом на нужном переулке", async () => {
    expect(await geo("2-я улица Катартал, 38 А")).toMatchObject({ lat: 41.28775, lon: 69.21207 });
  });
  it("неверный номер переулка — дом ищется на всех Катарталах", async () => {
    expect(await geo("32-я улица Катартал, 38А")).toMatchObject({ displayName: "Qatortol 2-ko'chasi, 38a" });
    expect(await geo("катарта 38а")).toMatchObject({ displayName: "Qatortol 2-ko'chasi, 38a" });
  });
  it("дом с другим старым названием улицы не подхватывается", async () => {
    const h = await geo("Мукими 120");
    expect(h?.displayName.startsWith("Muqimiy")).toBe(true);
    expect(h?.approx).toBe(true);
  });
  it("нет такого дома — ближайший по номеру, помечен как примерный", async () => {
    expect(await geo("Катартал 14")).toMatchObject({ lat: 41.2805, approx: true });
  });
  it("подсказки под полем — из справочника", async () => {
    const s = await streetSuggest({ streets: () => streets, houses: () => HOUSES, districtOf: () => "Chilonzor" })("Qatortol 2 38a");
    expect(s[0]).toMatchObject({ label: "Qatortol 2-ko'chasi, 38a", district: "Chilonzor", lat: 41.28775 });
  });
  it("запрос кириллицей — название кириллицей (name:ru из OSM), район под каждой подсказкой", async () => {
    const s = await streetSuggest({ streets: () => streets, houses: () => HOUSES, districtOf: () => "Chilonzor" })("2-я Катартал 38а");
    expect(s[0]).toMatchObject({ label: "2-я улица Катартал, 38a", district: "Chilonzor", lat: 41.28775 });
  });
});
