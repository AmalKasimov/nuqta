import { getData } from "@/lib/data";
import { errorResponse } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { langParam } from "../../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/p/:token — public passport, without tenant requests and passportId. Rate-limited by IP (token guessing). */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }): Promise<Response> {
  try {
    const { token } = await ctx.params;
    await enforceLimit(req, "publicPassport", null);
    return Response.json(await getData().getPublicPassport(token, langParam(new URL(req.url))));
  } catch (e) {
    return errorResponse(e, req);
  }
}
