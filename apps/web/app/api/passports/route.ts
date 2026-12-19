import { StartPassportRequest } from "@nuqta/contracts";
import { getData } from "@/lib/data";
import { errorResponse, sessionIdFrom } from "@/lib/http";
import { readJson } from "../_lib/handlers";

export const runtime = "nodejs";

/** POST /api/passports — start_passport. */
export async function POST(req: Request): Promise<Response> {
  try {
    const sessionId = sessionIdFrom(req);
    const body = StartPassportRequest.parse(await readJson(req));
    return Response.json(await getData().startPassport(sessionId, body));
  } catch (e) {
    return errorResponse(e);
  }
}
