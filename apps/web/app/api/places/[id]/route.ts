import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { formatParam, langParam } from "../../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/places/:id?format= */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    const url = new URL(req.url);
    return Response.json(await getData().getPlace(id, formatParam(url), langParam(url)));
  } catch (e) {
    return errorResponse(e, req);
  }
}
