// Общие ответы роутов: ошибки в форме ApiError docs/08.
import { ZodError } from "zod";
import { DataError } from "./data/errors";

const STATUS = { not_found: 404, bad_request: 400, not_configured: 503 } as const;

export function errorResponse(e: unknown): Response {
  if (e instanceof DataError) return Response.json({ error: { code: e.code, message: e.message } }, { status: STATUS[e.code] });
  if (e instanceof ZodError) return Response.json({ error: { code: "bad_request", message: e.message } }, { status: 400 });
  const message = e instanceof Error ? e.message : String(e);
  return Response.json({ error: { code: "internal", message } }, { status: 500 });
}

export function sessionIdFrom(req: Request): string {
  const id = req.headers.get("x-session-id");
  if (!id) throw new DataError("bad_request", "x-session-id header is required");
  return id;
}
