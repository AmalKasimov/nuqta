import { handleParse } from "@/lib/chat/handler";
import { errorResponse, langOf } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { guardedJson } from "../../_lib/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Свободный текст запроса: длину текста режет обработчик, здесь — потолок тела. */
const PARSE_BODY_MAX = 16 * 1024;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** POST /api/requests/parse — только application/json (415), тело ≤ 16 КБ (413), лимит по сессии и IP (429). */
export async function POST(req: Request): Promise<Response> {
  let json: unknown = null;
  try {
    const g = await guardedJson(req, PARSE_BODY_MAX);
    json = g.json;
    const sid = req.headers.get("x-session-id");
    await enforceLimit(req, "parse", sid && UUID_RE.test(sid) ? sid : null);
    return await handleParse(g.req);
  } catch (e) {
    return errorResponse(e, langOf(req, json));
  }
}
