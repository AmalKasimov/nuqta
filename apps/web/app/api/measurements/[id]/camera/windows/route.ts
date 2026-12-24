import { CameraUpload } from "@nuqta/contracts";
import { getData } from "@/lib/data";
import { cameraTokenOk } from "@/lib/camera-token";
import { errorResponse, HttpError, privateJson } from "@/lib/http";
import { enforceLimit } from "@/lib/rate-limit";
import { guardedJson } from "../../../../_lib/guard";

export const runtime = "nodejs";
const BODY_MAX = 512 * 1024;

/** POST /api/measurements/:id/camera/windows — 15-минутные окна с камеры, `Authorization: Bearer <ключ>`. Повтор безопасен. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await ctx.params;
    await enforceLimit(req, "camera", null);
    if (!cameraTokenOk(req, id)) throw new HttpError("unauthorized");
    const { json } = await guardedJson(req, BODY_MAX);
    return privateJson(await getData().putCameraWindows(id, CameraUpload.parse(json)));
  } catch (e) {
    return errorResponse(e, req);
  }
}
