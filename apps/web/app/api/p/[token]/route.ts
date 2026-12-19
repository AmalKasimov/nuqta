import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";

export const runtime = "nodejs";

/** GET /api/p/:token — public passport, without tenant requests. */
export async function GET(_req: Request, ctx: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const { token } = await ctx.params;
    return Response.json(await getData().getPublicPassport(token));
  } catch (e) {
    return errorResponse(e);
  }
}
