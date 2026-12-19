import { errorResponse } from "@/lib/http";
import { GEO_CACHE } from "../../_lib/handlers";
import { buildDistricts } from "../_lib/geo";

export const runtime = "nodejs";

/** GET /api/map/districts — district polygons with population, trade growth and best cell score. */
export async function GET(): Promise<Response> {
  try {
    return new Response(JSON.stringify(await buildDistricts()), { headers: { "content-type": "application/geo+json", "cache-control": GEO_CACHE } });
  } catch (e) {
    return errorResponse(e);
  }
}
