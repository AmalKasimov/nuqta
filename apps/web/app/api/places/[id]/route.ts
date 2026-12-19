import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { formatParam } from "../../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/places/:id?format= */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    return Response.json(await getData().getPlace(id, formatParam(new URL(req.url))));
  } catch (e) {
    return errorResponse(e);
  }
}
