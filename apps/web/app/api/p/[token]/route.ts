import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { langParam } from "../../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/p/:token — public passport, without tenant requests. */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const { token } = await ctx.params;
    return Response.json(await getData().getPublicPassport(token, langParam(new URL(req.url))));
  } catch (e) {
    return errorResponse(e);
  }
}
