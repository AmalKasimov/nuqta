import { beforeAll, describe, expect, it } from "vitest";
import { DistrictsFeatureCollection } from "@nuqta/contracts";
import { loadRoute, modes } from "../../_lib/test-utils";

describe.each(modes)("GET /api/map/districts [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("valid DistrictsFeatureCollection with Chilonzor", async () => {
    const res = await route.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage");
    const fc = DistrictsFeatureCollection.parse(await res.json());
    const chil = fc.features.find((f) => f.properties.district === "Chilonzor");
    expect(chil?.properties.population).toBeGreaterThan(100_000);
  });
});
