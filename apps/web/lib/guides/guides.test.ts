import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { SOURCE_URLS, exampleResult, getGuide, guideSource, rentTable, type SourceKey } from "./index";
import { GUIDE_LOCALES, GUIDE_SLUGS } from "./slugs";

const shape = (x: unknown): unknown =>
  Array.isArray(x) ? x.map(shape) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shape(v)])) : typeof x;

describe("статьи", () => {
  it("на трёх языках одна структура и те же источники", () => {
    for (const slug of GUIDE_SLUGS) for (const l of GUIDE_LOCALES) {
      const [a, b] = [getGuide("ru", slug), getGuide(l, slug)];
      expect(shape(b), `${l}/${slug}`).toEqual(shape(a));
      expect([b.sources, b.cta, b.sections.map((s) => s.table)]).toEqual([a.sources, a.cta, a.sections.map((s) => s.table)]);
    }
  });
  it("все подстановки заполнены", () => {
    for (const l of GUIDE_LOCALES) {
      for (const slug of GUIDE_SLUGS) expect(JSON.stringify(getGuide(l, slug))).not.toMatch(/\{\w+\}|undefined|NaN/);
      for (const k of Object.keys(SOURCE_URLS) as SourceKey[]) expect(guideSource(l, k).title).not.toMatch(/\{/);
    }
  });
  it("пример окупаемости: 20 млн / (22 400 × 30) → 30, 37 и 43 чека", () => {
    const r = exampleResult();
    expect([r.perCheck, r.checksPerDay, ...r.rentUp.map((x) => x.checksPerDay)]).toEqual([22_400, 30, 37, 43]);
  });
  it("районы с малым числом объявлений не показаны", () => {
    const { rows, city } = rentTable("ru");
    expect(city).toMatchObject({ median: "20", range: "14–25", n: "784" });
    expect(rows.map((r) => r.name)).not.toContain("Бектемир");
    expect(rows).toHaveLength(9);
  });
  it("в карте сайта все статьи на всех языках, личные экраны закрыты", () => {
    const urls = sitemap().map((x) => x.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.filter((u) => u.includes("/guides/"))).toHaveLength(3 * (GUIDE_SLUGS.length + 1));
    const closed = (robots().rules as { disallow: string[] }).disallow;
    for (const u of urls) expect(closed.some((d) => new URL(u).pathname.startsWith(d)), u).toBe(false);
  });
});
