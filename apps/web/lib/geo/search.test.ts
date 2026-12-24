// Поиск по живому справочнику: проспекты, ориентиры и улицы с именами городов (проверка 23.12).
import { describe, expect, it } from "vitest";
import { otherCity } from "../chat/prompts/lexicon";
import { detectDistricts } from "../chat/parse";
import { extractRules } from "../chat/interview";
import { streetGeocoder, streetSuggest } from "./geocode";
import { knownLandmark } from "./landmark";

const noNet = (() => { throw new Error("no network in tests"); }) as unknown as typeof fetch;
const geo = streetGeocoder({ fetchFn: noNet });
const suggest = streetSuggest();

describe("адреса на проспектах", () => {
  it.each(["ул. Навои 30", "Навои 30", "проспект Навои, 30", "Navoiy shoh ko'chasi 30"])("%s — проспект в центре, а не улочка за городом", async (q) => {
    const h = await geo(q);
    expect(h?.displayName).toBe("Navoiy shoh ko'chasi, 30");
    expect(h!.lat).toBeCloseTo(41.32, 1);
    expect(h!.lon).toBeGreaterThan(69.23);
  });
  it.each(["проспект Мустакиллик 75", "пр-т Мустакиллик 75"])("%s — центр", async (q) => {
    const h = await geo(q);
    expect(h!.lat).toBeCloseTo(41.32, 1);
    expect(h!.lon).toBeCloseTo(69.3, 1);
    const s = (await suggest(q))[0]!;
    expect(s.lat).toBeCloseTo(41.32, 1);
  });
});

describe("ориентиры без сети", () => {
  it("метро, ТЦ и парки находятся по-русски, по-узбекски и по-английски", async () => {
    expect(knownLandmark("лаваш возле метро Буюк Ипак Йули")).toMatchObject({ ru: "метро Буюк Ипак Йули", district: "Mirzo Ulugbek" });
    expect(knownLandmark("Buyuk Ipak Yoʻli metrosi yonida")?.district).toBe("Mirzo Ulugbek");
    expect(knownLandmark("у станции метро Новза хочу кофейню")?.ru).toBe("метро Новза");
    expect(knownLandmark("coffee shop near Magic City")?.en).toBe("Magic City");
    expect(knownLandmark("ТЦ Самарканд Дарваза")?.district).toBe("Shayhontohur");
    expect(knownLandmark("хочу кофейню")).toBeUndefined();
    expect((await suggest("метро Ойбек"))[0]).toMatchObject({ label: "метро Ойбек", district: "Mirobod" });
    expect(await geo("Magic City")).toMatchObject({ district: "Chilonzor" });
  });
  it("станция «Мирзо Улугбек» стоит в Чиланзаре, а не в одноимённом районе", () => {
    const l = knownLandmark("кофейня у метро Мирзо Улугбек")!;
    expect(l.district).toBe("Chilonzor");
    expect(detectDistricts("кофейня у метро Мирзо Улугбек".replace(l.phrase, " "))).toEqual([]);
  });
});

describe("город или улица", () => {
  it.each(["ул. Навои 30, фастфуд", "Навои 30", "улица Алишера Навои", "Farg'ona yo'li 5", "Бухарская улица 10", "ТЦ Самарканд Дарваза", "Navoiy ko'chasi 12", "проспект Навои"])("%s — Ташкент", (t) => expect(otherCity(t)).toBe(false));
  it.each(["кофейня в Самарканде", "аптека в Навои", "хочу в Бухаре до 5 млн сум", "Buxoroda qahvaxona", "Фергана, минимаркет", "кофейня Самарканд 50 м²"])("%s — другой город", (t) => expect(otherCity(t)).toBe(true));
});

describe("сумма без слова «аренда»", () => {
  it("месячная сумма — аренда, крупная — вложения", () => {
    expect(extractRules("аптека в Юнусабаде до 5 млн сум", {}).rentBudget).toEqual({ maxUsd: 413 });
    expect(extractRules("кофейня до $700", {}).rentBudget).toEqual({ maxUsd: 700 });
    expect(extractRules("кофейня на Чиланзаре до $10k", {}).rentBudget).toBeUndefined();
    expect(extractRules("кофейня, средний чек 45 000 сум", {}).rentBudget).toBeUndefined();
    expect(extractRules("бюджет $1500", {}).rentBudget).toBeUndefined();
  });
});
