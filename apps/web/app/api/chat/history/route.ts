import { handleHistory } from "@/lib/chat/handler";
import { checkSessionId, errorResponse } from "@/lib/http";
import { noStore } from "../../_lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/chat/history?sessionId=[&threadId=] — sessionId: uuid (не «demo»); ответ private, no-store. */
export async function GET(req: Request): Promise<Response> {
  try {
    checkSessionId(req, new URL(req.url).searchParams.get("sessionId"));
    return noStore(await handleHistory(req));
  } catch (e) {
    return errorResponse(e, req);
  }
}
