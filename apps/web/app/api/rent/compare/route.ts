import { world } from "@nuqta/fixtures";
import { rentComparisonFor, rentCompareResponse } from "@nuqta/places";
import { DataError } from "@/lib/data";
import { salesBotOn } from "@/lib/flags";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";

const positive = (url: URL, key: string): number | undefined => {
  const raw = url.searchParams.get(key);
  if (raw === null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) throw new DataError("bad_request", `${key} must be a positive number`);
  return n;
};

/** GET /api/rent/compare?placeId=&priceUsd=&areaM2= (docs/12 §4). За флагом SALES_BOT: выключен — 404. */
export async function GET(req: Request): Promise<Response> {
  try {
    if (!salesBotOn()) throw new DataError("not_found", "not found");
    const url = new URL(req.url);
    const placeId = url.searchParams.get("placeId");
    if (!placeId) throw new DataError("bad_request", "placeId is required");
    const priceUsd = positive(url, "priceUsd"), areaM2 = positive(url, "areaM2");
    if ((priceUsd === undefined) !== (areaM2 === undefined)) throw new DataError("bad_request", "priceUsd and areaM2 go together");
    const c = rentComparisonFor(world, placeId);
    if (!c) throw new DataError("not_found", `place ${placeId} not found or no rent snapshot`);
    return Response.json(rentCompareResponse(c, priceUsd !== undefined && areaM2 !== undefined ? { priceUsd, areaM2 } : undefined));
  } catch (e) {
    return errorResponse(e, req);
  }
}
