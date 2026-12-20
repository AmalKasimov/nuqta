import { getData } from "@/lib/data";
import { errorResponse, privateJson } from "@/lib/http";
import { langParam, sessionFor } from "../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/places?sessionId= — saved places. */
export async function GET(req: Request): Promise<Response> {
  try {
    return privateJson(await getData().listPlaces(sessionFor(req), langParam(new URL(req.url))));
  } catch (e) {
    return errorResponse(e, req);
  }
}
