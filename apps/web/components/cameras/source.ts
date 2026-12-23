// Источники вкладки «Камеры». Файлы и камера устройства живут только в этой вкладке браузера.
import type { Line } from "@/lib/vision/types";

export type Source =
  | { kind: "device"; id: string; deviceId?: string }
  | { kind: "file"; id: string; name: string; file: File }
  | { kind: "link"; id: string; name: string; line: Line | null };
export type LinkItem = { id: string; name: string; host: string; line: Line | null };

/** Понятный код ошибки (тексты — platform.cam.err.*) по исключению getUserMedia. */
export function cameraError(e: unknown): string {
  const name = e instanceof Error || e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "noCamera";
  if (name === "NotReadableError" || name === "AbortError") return "inUse";
  return "other";
}

const KNOWN = ["no_stream", "busy", "ended", "closed", "bad_url", "no_host", "private_host", "too_many", "offline", "gone"];
export const linkError = (code: string) => (KNOWN.includes(code) ? code : "other");

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const STEPS = [1, 2, 5, 10, 30, 60, 300, 900, 3600];
/** Проходы по равным отрезкам времени: шаг подбирается, чтобы на графике было не больше 12 точек. */
export function flow(events: { t: number; group: "person" | "vehicle" }[], from: number, to: number) {
  const step = STEPS.find((s) => (to - from) / s <= 12) ?? STEPS[STEPS.length - 1]!;
  const n = Math.max(2, Math.ceil((to - from) / step));
  const person = Array<number>(n).fill(0), vehicle = Array<number>(n).fill(0);
  for (const e of events) {
    const i = Math.min(n - 1, Math.max(0, Math.floor((e.t - from) / step)));
    (e.group === "person" ? person : vehicle)[i]!++;
  }
  return { step, person, vehicle };
}
