import { beforeAll, describe, expect, it } from "vitest";
import { DistrictsFeatureCollection } from "@nuqta/contracts";
import { get, loadRoute, mapModes as modes } from "../../_lib/test-utils";

describe.each(modes)("GET /api/map/districts [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("valid DistrictsFeatureCollection with Chilonzor", async () => {
    const res = await route.GET(get("/api/map/districts"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage");
    const fc = DistrictsFeatureCollection.parse(await res.json());
    const chil = fc.features.find((f) => f.properties.district === "Chilonzor");
    expect(chil?.properties.population).toBeGreaterThan(100_000);
    // лучший кофейный скор Чиланзара = №1 шорт-листа (C01400, 76 после аудита 20.12)
    expect(chil?.properties.bestScore).toBe(76);
  });

  it("bestScore depends on ?format=, 400 for unknown format", async () => {
    const lavash = DistrictsFeatureCollection.parse(await (await route.GET(get("/api/map/districts?format=lavash"))).json());
    expect(lavash.features.find((f) => f.properties.district === "Chilonzor")?.properties.bestScore).not.toBeUndefined();
    expect((await route.GET(get("/api/map/districts?format=sushi"))).status).toBe(400);
  });
});
