// Small helpers shared by the REST route handlers (docs/08 section 2).
import { Format } from "@nuqta/contracts";
import { DataError } from "@/lib/data";
import { sessionIdFrom } from "@/lib/http";

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new DataError("bad_request", "request body must be valid JSON");
  }
}

/** `?format=` is optional; an unknown value is a 400, not a silent default. */
export function formatParam(url: URL): Format | undefined {
  const raw = url.searchParams.get("format");
  if (raw === null) return undefined;
  const parsed = Format.safeParse(raw);
  if (!parsed.success) throw new DataError("bad_request", `format must be one of ${Format.options.join("|")}`);
  return parsed.data;
}

/** docs/08 lists `?sessionId=` for the list routes; the x-session-id header is the general rule. */
export function sessionFor(req: Request): string {
  return new URL(req.url).searchParams.get("sessionId") ?? sessionIdFrom(req);
}

export const GEO_CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";
