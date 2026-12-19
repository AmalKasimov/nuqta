import { beforeAll, describe, expect, it } from "vitest";
import { PassportDetail } from "@nuqta/contracts";
import { passportKatortol } from "@nuqta/fixtures";
import { ctx, get, loadRoute, modes } from "../../_lib/test-utils";

describe.each(modes)("GET /api/passports/:id [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("returns PassportDetail with tenant requests", async () => {
    const res = await route.GET(get("/x"), ctx({ id: passportKatortol.passport.passportId }));
    expect(res.status).toBe(200);
    expect(PassportDetail.parse(await res.json()).requests.length).toBeGreaterThan(0);
  });

  it("404 for unknown id", async () => {
    expect((await route.GET(get("/x"), ctx({ id: "nope" }))).status).toBe(404);
  });
});
