// Охрана роутов, которые отдают работу в lib/chat (обработчики там не знают про тип тела, размер и сессию).
import { checkSessionId, PRIVATE_NO_STORE, readBodyLimited, requireJson } from "@/lib/http";

/** Тело JSON не длиннее maxBytes → новый Request с тем же url и заголовками (тело уже прочитано) и разобранный JSON (или null). */
export async function guardedJson(req: Request, maxBytes: number): Promise<{ req: Request; json: unknown }> {
  requireJson(req);
  const text = await readBodyLimited(req, maxBytes);
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { req: new Request(req.url, { method: req.method, headers: req.headers, body: text }), json };
}

/** `sessionId` из тела, если есть строкой: проверка как у x-session-id (не «demo», uuid или своя подписанная cookie). */
export function checkBodySession(req: Request, json: unknown): void {
  const sid = json && typeof json === "object" ? (json as { sessionId?: unknown }).sessionId : undefined;
  if (typeof sid === "string") checkSessionId(req, sid);
}

/** Ответ обработчика с данными сессии → `cache-control: private, no-store`. */
export function noStore(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(PRIVATE_NO_STORE)) headers.set(k, v);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
