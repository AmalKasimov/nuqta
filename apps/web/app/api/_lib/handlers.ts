// Small helpers shared by the REST route handlers (docs/08 section 2).
import { Format, Lang } from "@nuqta/contracts";
import { DataError } from "@/lib/data";
import { checkSessionId, sessionIdFrom } from "@/lib/http";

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

/** `?lang=ru|uz` (docs/08): default ru; an unknown value is a 400. */
export function langParam(url: URL): Lang {
  return parseLang(url.searchParams.get("lang"));
}

/** `lang` in a POST body (docs/08): default ru; an unknown value is a 400. */
export function langBody(body: unknown): Lang {
  const raw = body && typeof body === "object" && "lang" in body ? (body as { lang: unknown }).lang : null;
  return parseLang(raw);
}

function parseLang(raw: unknown): Lang {
  if (raw === null || raw === undefined) return "ru";
  const parsed = Lang.safeParse(raw);
  if (!parsed.success) throw new DataError("bad_request", `lang must be one of ${Lang.options.join("|")}`);
  return parsed.data;
}

/** docs/08 lists `?sessionId=` for the list routes; the x-session-id header is the general rule. */
export function sessionFor(req: Request): string {
  const q = new URL(req.url).searchParams.get("sessionId");
  return q !== null ? checkSessionId(req, q) : sessionIdFrom(req);
}

/** x-session-id для чтения по id: нет заголовка — пустая сессия (ничей заказ/паспорт ей не принадлежит); есть — проверяется. */
export function ownerSession(req: Request): string {
  return req.headers.has("x-session-id") ? sessionIdFrom(req) : "";
}

export const GEO_CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";
