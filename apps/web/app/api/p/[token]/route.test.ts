import { beforeAll, describe, expect, it } from "vitest";
import { PublicPassport } from "@nuqta/contracts";
import { passportKatortol } from "@nuqta/fixtures";
import { ctx, get, loadRoute, modes } from "../../_lib/test-utils";

describe.each(modes)("GET /api/p/:token [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("public passport has no tenant requests", async () => {
    const res = await route.GET(get("/x"), ctx({ token: passportKatortol.shareToken }));
    expect(res.status).toBe(200);
    const body = await res.json();
    PublicPassport.parse(body);
    expect(body).not.toHaveProperty("requests");
  });

  it("404 for unknown token", async () => {
    expect((await route.GET(get("/x"), ctx({ token: "nope" }))).status).toBe(404);
  });
});
