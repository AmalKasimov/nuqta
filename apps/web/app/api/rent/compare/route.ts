import { RentCompareResponse } from "@nuqta/contracts";
import { world } from "@nuqta/fixtures";
import { rentComparisonFor, rentCompareResponse } from "@nuqta/places";
import { DataError } from "@/lib/data";
import { salesBotOn } from "@/lib/flags";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";

/** Разумные границы (аудит): аренда $1..$1 000 000 в месяц, площадь 1..10 000 м². Иначе ставка уходит в Infinity/0. */
const BOUNDS = { priceUsd: [1, 1_000_000], areaM2: [1, 10_000] } as const;
const bounded = (url: URL, key: keyof typeof BOUNDS): number | undefined => {
  const raw = url.searchParams.get(key);
  if (raw === null || raw === "") return undefined;
  const n = Number(raw);
  const [min, max] = BOUNDS[key];
  if (!Number.isFinite(n) || n < min || n > max) throw new DataError("bad_request", `${key} must be a number in ${min}..${max}`);
  return n;
};

/** GET /api/rent/compare?placeId=&priceUsd=&areaM2= (docs/12 §4). За флагом SALES_BOT: выключен — 404. */
export async function GET(req: Request): Promise<Response> {
  try {
    if (!salesBotOn()) throw new DataError("not_found", "not found");
    const url = new URL(req.url);
    const placeId = url.searchParams.get("placeId");
    if (!placeId) throw new DataError("bad_request", "placeId is required");
    const priceUsd = bounded(url, "priceUsd"), areaM2 = bounded(url, "areaM2");
    if ((priceUsd === undefined) !== (areaM2 === undefined)) throw new DataError("bad_request", "priceUsd and areaM2 go together");
    const c = rentComparisonFor(world, placeId);
    if (!c) throw new DataError("not_found", `place ${placeId} not found or no rent snapshot`);
    const body = rentCompareResponse(c, priceUsd !== undefined && areaM2 !== undefined ? { priceUsd, areaM2 } : undefined);
    // Ответ всегда по контракту: не сошёлся — 500 internal (в лог), а не кривые числа клиенту.
    const checked = RentCompareResponse.safeParse(body);
    if (!checked.success) throw new Error(`rent compare response off contract: ${checked.error.message}`);
    return Response.json(checked.data);
  } catch (e) {
    return errorResponse(e, req);
  }
}
