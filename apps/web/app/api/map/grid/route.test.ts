import { beforeAll, describe, expect, it } from "vitest";
import { GridFeatureCollection } from "@nuqta/contracts";
import { get, loadRoute, mapModes as modes } from "../../_lib/test-utils";

describe.each(modes)("GET /api/map/grid [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("valid GridFeatureCollection, at most 1.5 MB, cacheable", async () => {
    const res = await route.GET(get("/api/map/grid?format=coffee"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage");
    const text = await res.text();
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(1_500_000);
    const fc = GridFeatureCollection.parse(JSON.parse(text));
    expect(fc.features.length).toBeGreaterThan(1000);
    expect(fc.features.some((f) => f.properties.id === "C01395")).toBe(true);
  });

  it("scores match the shortlist (packages/score) and differ by format", async () => {
    const byId = async (format: string) => new Map(GridFeatureCollection.parse(await (await route.GET(get(`/api/map/grid?format=${format}`))).json())
      .features.map((f) => [f.properties.id, f.properties.score]));
    const coffee = await byId("coffee");
    expect([coffee.get("C01395"), coffee.get("C01331"), coffee.get("C01330"), coffee.get("C01529")]).toEqual([72, 72, 71, 71]);
    expect(coffee.get("C01530")).toBeLessThan(72); // 3 кофейни в квартале — штраф за конкуренцию
    const pharmacy = await byId("pharmacy");
    expect([...coffee].some(([id, s]) => pharmacy.get(id) !== s)).toBe(true);
    const chilonzorCoffee = [...coffee].filter(([id]) => id.startsWith("C01")).map(([, s]) => s);
    expect(Math.max(...chilonzorCoffee)).toBeGreaterThanOrEqual(72);
  });

  it("400 for unknown format", async () => {
    expect((await route.GET(get("/api/map/grid?format=sushi"))).status).toBe(400);
  });
});
