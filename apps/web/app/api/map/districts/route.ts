import { errorResponse } from "@/lib/http";
import { formatParam, GEO_CACHE } from "../../_lib/handlers";
import { buildDistricts } from "../_lib/geo";

export const runtime = "nodejs";

/** GET /api/map/districts[?format=] — district polygons with population, trade growth and best cell score for the format (default coffee). */
export async function GET(req: Request): Promise<Response> {
  try {
    const format = formatParam(new URL(req.url)) ?? "coffee";
    return new Response(JSON.stringify(await buildDistricts(format)), { headers: { "content-type": "application/geo+json", "cache-control": GEO_CACHE } });
  } catch (e) {
    return errorResponse(e, req);
  }
}
