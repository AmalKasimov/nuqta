import { beforeAll, describe, expect, it } from "vitest";
import { ApiError, PlacesListResponse } from "@nuqta/contracts";
import { get, loadRoute, modes, post, SESSION } from "../_lib/test-utils";

describe.each(modes)("GET /api/places [%s]", (mode) => {
  let list: typeof import("./route");
  let shortlists: typeof import("../shortlists/route");
  beforeAll(async () => {
    list = await loadRoute(mode, () => import("./route"));
    shortlists = await import("../shortlists/route");
  });

  it("returns saved places after a shortlist", async () => {
    await shortlists.POST(post("/api/shortlists", { format: "coffee", districts: ["Chilonzor"] }));
    const res = await list.GET(get(`/api/places?sessionId=${SESSION}`));
    expect(res.status).toBe(200);
    expect(PlacesListResponse.parse(await res.json()).length).toBeGreaterThanOrEqual(3);
  });

  it("accepts the x-session-id header and rejects a missing session", async () => {
    expect((await list.GET(get("/api/places", { "x-session-id": SESSION }))).status).toBe(200);
    const res = await list.GET(get("/api/places"));
    expect(res.status).toBe(400);
    ApiError.parse(await res.json());
  });
});
