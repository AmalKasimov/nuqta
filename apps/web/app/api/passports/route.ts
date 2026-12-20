import { StartPassportRequest } from "@nuqta/contracts";
import { getData } from "@/lib/data";
import { errorResponse, langOf, privateJson, sessionIdFrom } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { langBody, readJson } from "../_lib/handlers";

export const runtime = "nodejs";

/** POST /api/passports — start_passport. */
export async function POST(req: Request): Promise<Response> {
  let raw: unknown = null;
  try {
    const sessionId = sessionIdFrom(req);
    raw = await readJson(req);
    langBody(raw);
    const body = StartPassportRequest.parse(raw);
    await enforceLimit(req, "passports", sessionId);
    return privateJson(await getData().startPassport(sessionId, body));
  } catch (e) {
    return errorResponse(e, langOf(req, raw));
  }
}
