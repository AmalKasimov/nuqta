import { getData, DataError } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { formatParam, langParam } from "../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/compare?ids=a,b,c&format= */
export async function GET(req: Request): Promise<Response> {
  try {
    const url = new URL(req.url);
    const ids = (url.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (ids.length < 2) throw new DataError("bad_request", "ids must list at least 2 place ids, comma-separated");
    return Response.json(await getData().compare(ids, formatParam(url), langParam(url)));
  } catch (e) {
    return errorResponse(e, req);
  }
}
