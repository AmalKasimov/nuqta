import { handleThreads } from "@/lib/chat/handler";
import { checkSessionId, errorResponse } from "@/lib/http";
import { noStore } from "../../_lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/chat/threads?sessionId= — sessionId: uuid (не «demo»); ответ private, no-store. */
export async function GET(req: Request): Promise<Response> {
  try {
    checkSessionId(req, new URL(req.url).searchParams.get("sessionId"));
    return noStore(await handleThreads(req));
  } catch (e) {
    return errorResponse(e, req);
  }
}
