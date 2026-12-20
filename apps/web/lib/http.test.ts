import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DataError } from "./data/errors";
import { checkSessionId, errorResponse, HttpError, langOf, readBodyLimited, requireJson } from "./http";
import { SESSION_COOKIE, signedSid } from "./rate-limit";

const body = async (r: Response) => ((await r.json()) as { error: { code: string; message: string } }).error;

describe("errorResponse", () => {
  it("zod error → 400 bad_request with dictionary text, no raw zod message", async () => {
    const zerr = z.object({ a: z.string() }).safeParse({ a: 1 }).error!;
    const r = errorResponse(zerr, "uz");
    expect(r.status).toBe(400);
    const e = await body(r);
    expect(e.code).toBe("bad_request");
    expect(e.message).not.toContain("expected");
    expect(e.message).toContain("So'rov");
  });

  it("unexpected error (e.g. Supabase) → 500 internal with a generic text, detail only in the log", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const e = await body(errorResponse(new Error("supabase: duplicate key value violates unique constraint"), "ru"));
    expect(e.code).toBe("internal");
    expect(e.message).not.toContain("supabase");
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("DataError → its code, status and Retry-After; text from the dictionary", async () => {
    const r = errorResponse(new DataError("rate_limited", "x", { retryAfterS: 90 }), "ru");
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("90");
    expect((await body(r)).message).toContain("2 мин");
    const nf = errorResponse(new DataError("not_found", "passport secret-id not found"));
    expect(nf.status).toBe(404);
    expect((await body(nf)).message).not.toContain("secret-id");
  });

  it("lang from body, then ?lang=, default ru; never throws", () => {
    expect(langOf(new Request("http://x/?lang=uz"))).toBe("uz");
    expect(langOf(new Request("http://x/"), { lang: "uz" })).toBe("uz");
    expect(langOf(null, "garbage")).toBe("ru");
  });
});

describe("session ids (QA M2)", () => {
  const U = "33333333-3333-4333-8333-333333333333";
  const req = (cookie?: string) => new Request("http://x/", { headers: cookie ? { cookie } : {} });
  it("uuid passes, reserved demo and short ids → bad_request", () => {
    expect(checkSessionId(req(), U)).toBe(U);
    for (const id of ["demo", "x", "route-test-session", "", null]) {
      expect(() => checkSessionId(req(), id)).toThrow(DataError);
    }
  });
  it("demo is rejected even with any cookie", () => {
    expect(() => checkSessionId(req(`${SESSION_COOKIE}=${signedSid(U)}`), "demo")).toThrow(DataError);
  });
});

describe("body guards", () => {
  it("requireJson: application/json (with charset) passes, others → HttpError 415", async () => {
    expect(() => requireJson(new Request("http://x/", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" } }))).not.toThrow();
    let e: unknown;
    try {
      requireJson(new Request("http://x/", { method: "POST", headers: { "content-type": "text/plain" } }));
    } catch (x) {
      e = x;
    }
    expect(e).toBeInstanceOf(HttpError);
    const r = errorResponse(e, "uz");
    expect(r.status).toBe(415);
    expect((await body(r)).code).toBe("unsupported_media_type");
  });
  it("readBodyLimited: over the limit → 413 too_large", async () => {
    expect(await readBodyLimited(new Request("http://x/", { method: "POST", body: "abc" }), 3)).toBe("abc");
    await expect(readBodyLimited(new Request("http://x/", { method: "POST", body: "abcd" }), 3)).rejects.toBeInstanceOf(HttpError);
    expect(errorResponse(new HttpError("too_large")).status).toBe(413);
  });
});
