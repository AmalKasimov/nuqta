import { describe, expect, it } from "vitest";
import { landmarkPhrase, landmarkQueries } from "./landmark";
import { streetGeocoder } from "./geocode";
import { detectDistricts } from "@/lib/chat/parse";

describe("landmarkPhrase: ориентир из свободного текста", () => {
  it.each([
    ["Хочу открыть ресторан в районе метро ойбек", "метро ойбек"],
    ["кофейня у метро Новза", "метро Новза"],
    ["Oybek metrosi yonida qahvaxona", "Oybek metrosi"],
    ["аптека в ТЦ Самарканд Дарвоза", "ТЦ Самарканд Дарвоза"],
    ["лаваш рядом с рынком Чорсу", "рынок Чорсу"],
    ["около станции метро Ойбек", "метро Ойбек"],
  ])("%s → %s", (text, want) => expect(landmarkPhrase(text)).toBe(want));

  it.each(["кофейня на Чиланзаре до $700", "у меня бюджет 10к", "хочу открыть своё дело"])("%s → нет ориентира", (text) =>
    expect(landmarkPhrase(text)).toBeUndefined());
});

describe("landmarkQueries: ориентир по-узбекски, как в OSM", () => {
  it.each([
    ["метро ойбек", ["Oybek metrosi", "метро ойбек"]],
    ["метро Новза", ["Novza metrosi", "метро Новза"]],
    ["рынок Чорсу", ["Chorsu bozori", "рынок Чорсу"]],
    ["ТЦ Самарканд Дарвоза", ["Samarkand Darvoza", "ТЦ Самарканд Дарвоза"]],
    ["Oybek metrosi", ["Oybek metrosi"]],
  ])("%s", (phrase, want) => expect(landmarkQueries(phrase)).toEqual(want));
});

describe("геокодер: ориентир в грязной фразе", () => {
  it("целиком не нашёлся → второй запрос одним ориентиром", async () => {
    const qs: string[] = [];
    const fetchFn = (async (url: string) => {
      const q = new URL(url).searchParams.get("q")!;
      qs.push(q);
      // как отвечает настоящий Nominatim: кириллицу не знает, район в address.district
      const rows = q === "Oybek metrosi"
        ? [{ display_name: "Oybek metrosi, Shahrisabz ko'chasi, Mirobod Tumani, Toshkent", lat: "41.299", lon: "69.274", address: { district: "Mirobod Tumani" } }]
        : [];
      return new Response(JSON.stringify(rows));
    }) as typeof fetch;
    const geo = streetGeocoder({ fetchFn, streets: () => [], houses: () => ({}) });
    const hit = await geo("в районе метро ойбек");
    expect(qs).toEqual(["в районе метро ойбек", "Oybek metrosi"]);
    expect(hit?.district).toBe("Mirobod Tumani");
  });

  it("район из ответа Nominatim узнаём по нашему словарю", () => {
    expect(detectDistricts("Shayhontohur Tumani")).toEqual(["Shayhontohur"]);
    expect(detectDistricts("Mirobod Tumani")).toEqual(["Mirobod"]);
  });
});

describe("QA 20.12 M3: «ул. Катартал, 12» — сама улица, а не выбор из проездов", () => {
  it("названа улица — точка на Qatortol ko'chasi; без «ул.» — как раньше", async () => {
    const geo = streetGeocoder({ fetchFn: (async () => new Response("[]")) as typeof fetch });
    const hit = await geo("ул. Катартал, 12");
    expect(hit?.options).toBeUndefined();
    expect(hit?.displayName).toMatch(/^Qatortol ko.chasi, 12$/);
    expect(hit?.lat).toBeTypeOf("number");
    expect((await geo("улица Катартал"))?.displayName).toMatch(/^Qatortol ko.chasi$/);
  });
});
