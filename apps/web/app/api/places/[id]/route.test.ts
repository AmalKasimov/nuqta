import { beforeAll, describe, expect, it } from "vitest";
import { ApiError, PlaceDetail } from "@nuqta/contracts";
import { EVOS_PLACE_ID } from "@nuqta/fixtures";
import { ctx, get, loadRoute, modes } from "../../_lib/test-utils";

describe.each(modes)("GET /api/places/:id [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("returns PlaceDetail", async () => {
    const res = await route.GET(get(`/api/places/${EVOS_PLACE_ID}?format=coffee`), ctx({ id: EVOS_PLACE_ID }));
    expect(res.status).toBe(200);
    const p = PlaceDetail.parse(await res.json());
    expect(p.placeId).toBe(EVOS_PLACE_ID);
  });

  it("404 for an unknown place, 400 for an unknown format", async () => {
    const miss = await route.GET(get("/api/places/nope"), ctx({ id: "nope" }));
    expect(miss.status).toBe(404);
    expect(ApiError.parse(await miss.json()).error.code).toBe("not_found");
    expect((await route.GET(get(`/api/places/${EVOS_PLACE_ID}?format=sushi`), ctx({ id: EVOS_PLACE_ID }))).status).toBe(400);
  });
});
