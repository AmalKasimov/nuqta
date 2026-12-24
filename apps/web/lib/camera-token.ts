// Ключ камеры: HMAC от id замера. В базе не хранится, подходит только к одному замеру и только на запись окон.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookieKey } from "./rate-limit";

export function cameraToken(measurementId: string, key: Buffer = cookieKey()): string {
  return createHmac("sha256", key).update(`camera-v1:${measurementId}`).digest("base64url");
}

export function cameraTokenOk(req: Request, measurementId: string, key: Buffer = cookieKey()): boolean {
  const got = Buffer.from(/^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "");
  const want = Buffer.from(cameraToken(measurementId, key));
  return got.length === want.length && timingSafeEqual(got, want);
}
