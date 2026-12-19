import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";

/** GET /api/places/:id/measure-options */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    return Response.json(await getData().getMeasureOptions(id));
  } catch (e) {
    return errorResponse(e);
  }
}
