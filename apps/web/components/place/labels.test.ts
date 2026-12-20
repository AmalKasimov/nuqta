import { describe, expect, it } from "vitest";
import { translate } from "@nuqta/ui-kit/src/translate";
import ru from "../../messages/ru/chat.json";
import uz from "../../messages/uz/chat.json";
import ruPlace from "../../messages/ru/place.json";
import { areaText, cleanListingTitle, fixNear, placeTitle, plainWords, uzApostrophe } from "./labels";

const tRu = (k: string, p?: Record<string, string | number>) => translate(ru, k, p);
const tUz = (k: string, p?: Record<string, string | number>) => translate(uz, k, p);
const plain = (s: string | null) => s?.replace(/\u2060/g, "") ?? null;

describe("place labels", () => {
  it("ориентир в именительном — в кавычки, аббревиатуры и латиница как есть", () => {
    expect(fixNear("Чиланзар, у Частная клиника")).toBe("Чиланзар, у «Частная клиника»");
    expect(fixNear("Чиланзар, у ТЦ Integro")).toBe("Чиланзар, у ТЦ Integro");
    expect(fixNear("Чиланзар, у Meram Shopping Centre")).toBe("Чиланзар, у Meram Shopping Centre");
    expect(placeTitle("Чиланзар, центр квартала", "ru")).toBe("Чиланзар, центр квартала");
    // перенос не рвёт имя на «Yunus- / obod»
    expect(placeTitle("Atlas Yunus-obod", "uz")).toBe("Atlas Yunus\u2060-\u2060obod");
  });
  it("район одним написанием (словарь), «р-н» не рвётся", () => {
    expect(plain(areaText("р-н Чиланзар, Ташкент", tRu, "ru"))).toBe("Чиланзарский р-н, Ташкент");
    expect(areaText("р-н Чиланзар, Ташкент", tRu, "ru")).toContain("р\u2060-\u2060н");
    expect(plain(areaText("р-н Мирзо-Улугбек, Ташкент", tRu, "ru"))).toBe("Мирзо-Улугбекский р-н, Ташкент");
    expect(areaText("Mirzo Ulug'bek tumani, Toshkent", tUz, "uz")).toBe("Mirzo Ulugʻbek tumani, Toshkent");
    expect(areaText("что-то иное", tRu, "ru")).toBe("что-то иное");
    expect(areaText(undefined, tRu, "ru")).toBeNull();
  });
  it("узбекский апостроф → ʻ", () => {
    expect(uzApostrophe("Mirzo Ulug'bek, o‘quv markazi yonida")).toBe("Mirzo Ulugʻbek, oʻquv markazi yonida");
  });
});

describe("plain words", () => {
  const tP = (k: string) => translate(ruPlace, k);
  it("жаргон «пятак» → простые слова, регистр первой буквы сохраняется", () => {
    expect(plainWords("Пятак (общепит рядом)", tP)).toBe("Общепит рядом");
    expect(plainWords("сильный пятак", tP)).toBe("много общепита рядом");
    expect(plainWords("пятака нет", tP)).toBe("пятака нет");
    expect(plainWords("ул. Катортол, 12", tP)).toBe("ул. Катартал, 12");
  });
});

describe("OLX titles", () => {
  it("чистит заголовок объявления без смены смысла", () => {
    expect(cleanListingTitle("Офис в аренду 37м²  |Ижарага офис |Ofis ijara 37м²")).toBe("Офис в аренду 37м²");
    expect(cleanListingTitle("Срочно Сдаётся Нежилое Дружба / Медиа Парк 130м2 Первая Линия")).toBe("Сдаётся Нежилое Дружба / Медиа Парк 130м2 Первая Линия");
    expect(cleanListingTitle("АРЕНДА В ЦЕНТРЕ  Тарас Шевченко")).toBe("Аренда в центре Тарас Шевченко");
    expect(cleanListingTitle("Сдам! коммерческое помещение 40 м²")).toBe("Сдам коммерческое помещение 40 м²");
    expect(cleanListingTitle("здаю в аренду на чиланзаре,магазин")).toBe("Здаю в аренду на чиланзаре, магазин");
  });
});
