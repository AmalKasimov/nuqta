import { describe, expect, it } from "vitest";
import { spokenNumbers } from "./numbers";

describe("spokenNumbers", () => {
  it.each([
    ["аренда до семисот долларов", 700],
    ["до $700", 700],
    ["бюджет 2к", 2000],
    ["до 1,5 тыс", 1500],
    ["полторы тысячи", 1500],
    ["аренда до полутора тысяч", 1500],
    ["yetti yuz dollargacha", 700],
    ["10 ming", 10000],
  ])("%s → %d", (text, n) => {
    expect(spokenNumbers(text).has(n)).toBe(true);
  });
  it("не выдумывает", () => {
    expect(spokenNumbers("кофейня на Чиланзаре").size).toBe(0);
  });
});
