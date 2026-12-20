import { getData } from "@/lib/data";
import { errorResponse, privateJson, sessionIdFrom } from "@/lib/http";
import { langBody, readJson } from "../../../_lib/handlers";

export const runtime = "nodejs";

/** POST /api/measurements/:id/simulate — демо «перемотать»: заказ этой сессии → готовый синтетический замер (demo: true). Тело: { lang? }. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const sessionId = sessionIdFrom(req);
    const { id } = await ctx.params;
    const raw = req.headers.get("content-length") === "0" ? {} : await readJson(req).catch(() => ({}));
    return privateJson(await getData().simulateMeasurement(sessionId, id, langBody(raw)));
  } catch (e) {
    return errorResponse(e, req);
  }
}
