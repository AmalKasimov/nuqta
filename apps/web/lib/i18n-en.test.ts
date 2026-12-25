import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractNumbers } from "./chat/numbers";
import { parseRequest } from "./chat/parse";
import { STRINGS } from "./chat/prompts/strings";
import { OFFER_LATER_RE, OFFER_YES_RE } from "./chat/sales";
import { parseLocale, pickLocale } from "./i18n-locale";

type Tree = { [k: string]: string | Tree };
const load = (lang: string, f: string) => JSON.parse(readFileSync(new URL(`../messages/${lang}${f}.json`, import.meta.url), "utf8")) as Tree;
const flat = (t: Tree, p = ""): [string, string][] => Object.entries(t).flatMap(([k, v]) => (typeof v === "string" ? [[p + k, v] as [string, string]] : flat(v, `${p}${k}.`)));
const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

describe("english interface", () => {
  it.each(["", "/chat", "/measure", "/place", "/platform"])("messages%s: same keys and variables as ru, no Cyrillic", (f) => {
    const ru = new Map(flat(load("ru", f))), en = new Map(flat(load("en", f)));
    expect([...en.keys()].sort()).toEqual([...ru.keys()].sort());
    for (const [k, v] of en) {
      expect(v, k).not.toMatch(/\p{Script=Cyrillic}/u);
      expect(vars(v), k).toEqual(vars(ru.get(k)!));
    }
  });
  it("bot strings have no Cyrillic", () => expect(JSON.stringify(STRINGS.en)).not.toMatch(/\p{Script=Cyrillic}/u));
  it("locale cookie", () => expect([parseLocale("en"), parseLocale("uz"), parseLocale("de")]).toEqual(["en", "uz", "ru"]));
  it.each([
    ["ru", "en-US,en;q=0.9", "ru"],
    [undefined, "en-US,en;q=0.9", "en"],
    [undefined, "ru-RU,ru;q=0.9,en;q=0.8", "ru"],
    [undefined, "uz-Latn-UZ,uz;q=0.9,ru;q=0.8", "uz"],
    [undefined, "hi-IN,hi;q=0.9", "en"],
    [undefined, "de,ru;q=0.3,en;q=0.7", "en"],
    [undefined, "en;q=0,ru", "ru"],
    ["de", "en", "en"],
    [undefined, null, "ru"],
    [undefined, "*", "ru"],
  ])("first visit: cookie %s, browser %s → %s", (cookie, accept, want) => expect(pickLocale(cookie, accept)).toBe(want));
  it("reads English requests", async () => {
    const r = JSON.stringify(await parseRequest("coffee shop to go in Chilanzar, budget $10,000, rent up to $700", "en"));
    for (const x of ["coffee", "Chilonzor", "10000", "700"]) expect(r).toContain(x);
  });
  it("thousands with a comma", () => expect(extractNumbers("9,840 people, 2,53 and 76 of 100")).toEqual([9840, 2.53, 76, 100]));
  it("yes / no", () => {
    expect(OFFER_YES_RE.test("yes please")).toBe(true);
    expect(OFFER_LATER_RE.test("no, thanks")).toBe(true);
    expect(OFFER_LATER_RE.test("no, my address is Mukimi 5")).toBe(false);
  });
});
