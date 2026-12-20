import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DataError } from "./data/errors";
import { errorResponse, langOf } from "./http";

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
