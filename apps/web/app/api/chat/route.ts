import { handleChat } from "@/lib/chat/handler";
import { errorResponse, langOf } from "@/lib/http";
import { checkBodySession, guardedJson } from "../_lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Сообщение ≤ 1000 символов + слоты и контекст: 64 КБ хватает с запасом. */
const CHAT_BODY_MAX = 64 * 1024;

/** POST /api/chat — только application/json (иначе 415), тело ≤ 64 КБ (413), sessionId — uuid, не «demo». */
export async function POST(req: Request): Promise<Response> {
  let json: unknown = null;
  try {
    const g = await guardedJson(req, CHAT_BODY_MAX);
    json = g.json;
    checkBodySession(g.req, json);
    return await handleChat(g.req);
  } catch (e) {
    return errorResponse(e, langOf(req, json));
  }
}
