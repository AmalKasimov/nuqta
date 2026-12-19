import { beforeAll, describe, expect, it } from "vitest";
import { ApiError, ShortlistResponse } from "@nuqta/contracts";
import { loadRoute, modes, post } from "../_lib/test-utils";

describe.each(modes)("POST /api/shortlists [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("coffee / Chilonzor control values (docs/08 section 3)", async () => {
    const res = await route.POST(post("/api/shortlists", { format: "coffee", districts: ["Chilonzor"] }));
    expect(res.status).toBe(200);
    const body = ShortlistResponse.parse(await res.json());
    expect(body.places.map((p) => p.score)).toEqual([76, 76, 75, 71]);
    expect(body.places.map((p) => p.placeId)).toEqual(["cell-C01530", "cell-C01400", "cell-C01466", "evos-chilanzar"]);
  });

  it("400 on invalid body, bad JSON and missing session", async () => {
    expect((await route.POST(post("/api/shortlists", { format: "sushi" }))).status).toBe(400);
    expect((await route.POST(post("/api/shortlists", "{not json"))).status).toBe(400);
    const res = await route.POST(post("/api/shortlists", { format: "coffee" }, {}));
    expect(res.status).toBe(400);
    ApiError.parse(await res.json());
  });
});
