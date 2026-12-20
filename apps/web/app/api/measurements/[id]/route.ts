import { getData } from "@/lib/data";
import { errorResponse, privateJson } from "@/lib/http";
import { langParam, ownerSession } from "../../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/measurements/:id — заказ своей сессии (x-session-id) или демо-замер; чужой → 404. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    return privateJson(await getData().getMeasurement(id, langParam(new URL(req.url)), ownerSession(req)));
  } catch (e) {
    return errorResponse(e, req);
  }
}
