import { errorResponse } from "@/lib/http";
import { formatParam, GEO_CACHE } from "../../_lib/handlers";
import { buildGrid } from "../_lib/geo";

export const runtime = "nodejs";

/** GET /api/map/grid?format= — 500 m cells {id, score, district}; score from packages/score for the format (default coffee). */
export async function GET(req: Request): Promise<Response> {
  try {
    const format = formatParam(new URL(req.url)) ?? "coffee";
    return new Response(JSON.stringify(await buildGrid(format)), { headers: { "content-type": "application/geo+json", "cache-control": GEO_CACHE } });
  } catch (e) {
    return errorResponse(e, req);
  }
}
