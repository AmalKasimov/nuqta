import { errorResponse } from "@/lib/http";
import { formatParam, GEO_CACHE } from "../../_lib/handlers";
import { buildGrid } from "../_lib/geo";

export const runtime = "nodejs";

/** GET /api/map/grid?format= — 500 m cells {id, score, district}. Scores are format-independent until packages/score lands. */
export async function GET(req: Request): Promise<Response> {
  try {
    formatParam(new URL(req.url));
    return new Response(JSON.stringify(await buildGrid()), { headers: { "content-type": "application/geo+json", "cache-control": GEO_CACHE } });
  } catch (e) {
    return errorResponse(e);
  }
}
