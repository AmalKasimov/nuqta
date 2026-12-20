import { beforeAll, describe, expect, it } from "vitest";
import { PublicPassport } from "@nuqta/contracts";
import { passportKatortol } from "@nuqta/fixtures";
import { WRITE_LIMITS } from "@/lib/rate-limit";
import { ctx, get, loadRoute, modes } from "../../_lib/test-utils";

describe.each(modes)("GET /api/p/:token [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("public passport (old 8-char token still works) has no tenant requests and no passportId", async () => {
    const res = await route.GET(get("/x"), ctx({ token: passportKatortol.shareToken }));
    expect(res.status).toBe(200);
    const body = await res.json();
    PublicPassport.parse(body);
    expect(body).not.toHaveProperty("requests");
    expect(body).not.toHaveProperty("passportId");
  });

  it("404 for unknown token", async () => {
    expect((await route.GET(get("/x"), ctx({ token: "nope" }))).status).toBe(404);
  });

  it("token guessing from one IP → 429 with Retry-After", async () => {
    const from = () => get("/x", { "x-forwarded-for": "203.0.113.77" });
    for (let i = 0; i < WRITE_LIMITS.publicPassport.ip.limit; i++) await route.GET(from(), ctx({ token: `guess${i}` }));
    const res = await route.GET(from(), ctx({ token: passportKatortol.shareToken }));
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("rate_limited");
  });
});
