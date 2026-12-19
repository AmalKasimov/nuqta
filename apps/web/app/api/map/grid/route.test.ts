import { beforeAll, describe, expect, it } from "vitest";
import { GridFeatureCollection } from "@nuqta/contracts";
import { get, loadRoute, modes } from "../../_lib/test-utils";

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

  it("400 for unknown format", async () => {
    expect((await route.GET(get("/api/map/grid?format=sushi"))).status).toBe(400);
  });
});
