import { getData, DataError } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { formatParam, langParam } from "../_lib/handlers";

export const runtime = "nodejs";

/** Шорт-лист — 3–4 места (docs/08 find_shortlist), сравнение — не больше 4. */
const COMPARE_MAX_IDS = 4;
const ID_MAX = 100;

/** GET /api/compare?ids=a,b,c&format= — 2..4 разных id; лимит по IP. */
export async function GET(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url);
    const raw = url.searchParams.get("ids") ?? "";
    if (raw.length > COMPARE_MAX_IDS * (ID_MAX + 1)) throw new DataError("bad_request", "ids is too long");
    const ids = [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean))];
    if (ids.length < 2) throw new DataError("bad_request", "ids must list at least 2 different place ids, comma-separated");
    if (ids.length > COMPARE_MAX_IDS) throw new DataError("bad_request", `ids must list at most ${COMPARE_MAX_IDS} place ids`);
    if (ids.some((id) => id.length > ID_MAX)) throw new DataError("bad_request", "place id is too long");
    const format = formatParam(url), lang = langParam(url);
    await enforceLimit(req, "compare", null);
    return Response.json(await getData().compare(ids, format, lang));
  } catch (e) {
    return errorResponse(e, req);
  }
}
