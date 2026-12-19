import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";

/** GET /api/measurements/:id */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    return Response.json(await getData().getMeasurement(id));
  } catch (e) {
    return errorResponse(e);
  }
}
