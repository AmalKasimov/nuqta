import { beforeAll, describe, expect, it } from "vitest";
import { PublicPassport, StartPassportResponse } from "@nuqta/contracts";
import { DEMO_SESSION_ID } from "@nuqta/db";
import { LANDLORD_SOURCE_ID, passportKatortol } from "@nuqta/fixtures";
import { ctx, get, loadRoute, modes, post, sid } from "../../_lib/test-utils";

describe.each(modes)("GET /api/passports/:id [%s]", (mode) => {
  let r: { byId: typeof import("./route"); create: typeof import("../route"); pub: typeof import("../../p/[token]/route") };
  beforeAll(async () => {
    r = await loadRoute(mode, async () => ({ byId: await import("./route"), create: await import("../route"), pub: await import("../../p/[token]/route") }));
  });
  const as = (id: string) => get("/x", { "x-session-id": id });

  it("reserved demo session is not a client session: demo passport with tenant requests is not readable (QA M2)", async () => {
    const res = await r.byId.GET(as(DEMO_SESSION_ID), ctx({ id: passportKatortol.passport.passportId }));
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).not.toContain("requests");
    // Публичная версия демо-паспорта по токену доступна всем, без заявок.
    const pub = await r.pub.GET(get("/x"), ctx({ token: passportKatortol.passport.shareUrl.split("/").pop()! }));
    if (pub.status === 200) expect(await pub.json()).not.toHaveProperty("requests");
  });

  it("short guessable session ids are rejected (uuid only)", async () => {
    expect((await r.byId.GET(as("x"), ctx({ id: passportKatortol.passport.passportId }))).status).toBe(400);
  });

  it("another session or no session → 404, unknown id → 404", async () => {
    expect((await r.byId.GET(as(sid("someone-else")), ctx({ id: passportKatortol.passport.passportId }))).status).toBe(404);
    expect((await r.byId.GET(get("/x"), ctx({ id: passportKatortol.passport.passportId }))).status).toBe(404);
    expect((await r.byId.GET(as(sid("someone-else")), ctx({ id: "nope" }))).status).toBe(404);
  });

  it("new passport: 128-bit share token; public view leaks neither passportId nor the owner session", async () => {
    const owner = sid("landlord-session-a1");
    const created = StartPassportResponse.parse(await (await r.create.POST(post("/api/passports", { address: "Test, 7", areaM2: 30, freeFrom: "2027-01-01" }, { "x-session-id": owner }))).json());
    expect(created.shareToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect((await r.byId.GET(as(owner), ctx({ id: created.passportId }))).status).toBe(200);
    expect((await r.byId.GET(as(sid("intruder")), ctx({ id: created.passportId }))).status).toBe(404);

    const res = await r.pub.GET(get("/x"), ctx({ token: created.shareToken }));
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = PublicPassport.parse(JSON.parse(text));
    expect(JSON.parse(text)).not.toHaveProperty("passportId");
    expect(JSON.parse(text)).not.toHaveProperty("requests");
    expect(text).not.toContain(owner);
    expect(text).not.toContain(created.passportId);
    expect(body.facts[0]!.source.id).toBe(LANDLORD_SOURCE_ID);
  });
});
