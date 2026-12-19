import { beforeAll, describe, expect, it } from "vitest";
import { CompareResponse } from "@nuqta/contracts";
import { get, loadRoute, modes } from "../_lib/test-utils";

const IDS = "evos-chilanzar,cell-C01331,cell-C01330";

describe.each(modes)("GET /api/compare [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("returns rows and bestIndex", async () => {
    const res = await route.GET(get(`/api/compare?ids=${IDS}&format=coffee`));
    expect(res.status).toBe(200);
    const body = CompareResponse.parse(await res.json());
    expect(body.rows[0]!.values).toHaveLength(3);
    expect(body.bestIndex).toBeLessThan(3);
  });

  it("400 with fewer than 2 ids", async () => {
    expect((await route.GET(get("/api/compare?ids=cell-C01331"))).status).toBe(400);
    expect((await route.GET(get("/api/compare"))).status).toBe(400);
  });
});
