import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { langParam } from "../../_lib/handlers";

export const runtime = "nodejs";

/** Нет x-session-id — пустая сессия: ничей заказ/паспорт ей не принадлежит (демо-замеры видны всем). */
const ownerSession = (req: Request) => req.headers.get("x-session-id") ?? "";

/** GET /api/measurements/:id — заказ своей сессии (x-session-id) или демо-замер; чужой → 404. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    return Response.json(await getData().getMeasurement(id, langParam(new URL(req.url)), ownerSession(req)));
  } catch (e) {
    return errorResponse(e, req);
  }
}
