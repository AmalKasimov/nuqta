import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { langParam } from "../../_lib/handlers";

export const runtime = "nodejs";

/** Нет x-session-id — пустая сессия: ничей заказ/паспорт ей не принадлежит (демо-замеры видны всем). */
const ownerSession = (req: Request) => req.headers.get("x-session-id") ?? "";

/** GET /api/passports/:id — только для сессии-владельца (x-session-id), иначе 404: в паспорте заявки арендаторов. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    return Response.json(await getData().getPassport(id, langParam(new URL(req.url)), ownerSession(req)));
  } catch (e) {
    return errorResponse(e, req);
  }
}
