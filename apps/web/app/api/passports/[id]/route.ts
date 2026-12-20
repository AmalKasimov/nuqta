import { getData } from "@/lib/data";
import { errorResponse, privateJson } from "@/lib/http";
import { langParam, ownerSession } from "../../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/passports/:id — только для сессии-владельца (x-session-id), иначе 404: в паспорте заявки арендаторов. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    return privateJson(await getData().getPassport(id, langParam(new URL(req.url)), ownerSession(req)));
  } catch (e) {
    return errorResponse(e, req);
  }
}
