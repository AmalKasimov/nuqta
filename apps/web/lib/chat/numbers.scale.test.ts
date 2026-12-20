import { describe, expect, it } from "vitest";
import { collectNumbers, extractNumbers } from "./numbers";

describe("проверка цифр: шкала оценки", () => {
  it("«оценка 73 из 100» проходит, если 73 есть в данных: 100 — шкала, а не цифра", () => {
    const allowed = collectNumbers({ score: 73 });
    expect(extractNumbers("Оценка 73 из 100, место сильное.").every((n) => allowed.has(n))).toBe(true);
  });
  it("выдуманная цифра по-прежнему не проходит", () => {
    const allowed = collectNumbers({ score: 73 });
    expect(extractNumbers("Рядом 40 кофеен.").every((n) => allowed.has(n))).toBe(false);
  });
});
