import { ShortlistRequest } from "@nuqta/contracts";
import { getData } from "@/lib/data";
import { errorResponse, langOf, privateJson, sessionIdFrom } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { langBody, readJson } from "../_lib/handlers";

export const runtime = "nodejs";

/** POST /api/shortlists — find_shortlist. */
export async function POST(req: Request): Promise<Response> {
  let raw: unknown = null;
  try {
    const sessionId = sessionIdFrom(req);
    raw = await readJson(req);
    const body = ShortlistRequest.parse(raw);
    await enforceLimit(req, "shortlists", sessionId);
    return privateJson(await getData().findShortlist(sessionId, body, langBody(raw)));
  } catch (e) {
    return errorResponse(e, langOf(req, raw));
  }
}
