import { ShortlistRequest } from "@nuqta/contracts";
import { getData } from "@/lib/data";
import { errorResponse, sessionIdFrom } from "@/lib/http";
import { langBody, readJson } from "../_lib/handlers";

export const runtime = "nodejs";

/** POST /api/shortlists — find_shortlist. */
export async function POST(req: Request): Promise<Response> {
  try {
    const sessionId = sessionIdFrom(req);
    const raw = await readJson(req);
    const body = ShortlistRequest.parse(raw);
    return Response.json(await getData().findShortlist(sessionId, body, langBody(raw)));
  } catch (e) {
    return errorResponse(e);
  }
}
