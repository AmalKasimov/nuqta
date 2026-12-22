import { getData } from "@/lib/data";
import { cameraToken } from "@/lib/camera-token";
import { errorResponse, privateJson, sessionIdFrom } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

/** POST /api/measurements/:id/camera — ключ для камеры своего замера (чужой и демо → 404). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const sessionId = sessionIdFrom(req);
    const { id } = await ctx.params;
    await enforceLimit(req, "measurements", sessionId);
    await getData().assertOwnMeasurement(sessionId, id);
    return privateJson({ measurementId: id, token: cameraToken(id) });
  } catch (e) {
    return errorResponse(e, req);
  }
}
