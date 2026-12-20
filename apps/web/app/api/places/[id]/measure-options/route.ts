import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { langParam } from "../../../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/places/:id/measure-options */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    return Response.json(await getData().getMeasureOptions(id, langParam(new URL(req.url))));
  } catch (e) {
    return errorResponse(e, req);
  }
}
