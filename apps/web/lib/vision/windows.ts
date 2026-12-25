// Счёт камеры на сайте → окна замера (docs/08 §Камера). Чистые функции: отправка в components/cameras/useMeasurementSync.ts.
import { AgeBand, type CameraWindow } from "@nuqta/contracts";
import { WINDOW_MS, type CamLog } from "./log";

/** Детей в группах замера нет: они идут в «неизвестно», иначе раздули бы долю 15–24. */
function ageRows(ages: Record<string, number>): CameraWindow["people"] {
  const by = new Map<CameraWindow["people"][number]["ageBand"], number>();
  for (const [age, n] of Object.entries(ages)) {
    const band = AgeBand.safeParse(age).data ?? "unknown";
    by.set(band, (by.get(band) ?? 0) + n);
  }
  return [...by].map(([ageBand, count]) => ({ ageBand, gender: "unknown" as const, count }));
}

/** Законченные окна всех счётов этого замера. Идущее окно ждёт своего конца. */
export function closedWindows(logs: readonly CamLog[], measurementId: string, now: number, fps: number): CameraWindow[] {
  const best = new Map<number, { door: boolean; row: CamLog["rows"][string]; cars: Record<string, number>; ages: Record<string, number> }>();
  for (const log of logs) {
    if (log.m !== measurementId) continue;
    for (const [key, row] of Object.entries(log.rows)) {
      const ts = Number(key);
      if (ts + WINDOW_MS > now) continue;
      // Линию сдвинули посреди окна: у счётов разные линии, складывать нельзя, берём тот, что смотрел дольше.
      if ((best.get(ts)?.row[3] ?? -1) < row[3]) best.set(ts, { door: log.door, row, cars: log.cars?.[key] ?? {}, ages: log.ages?.[key] ?? {} });
    }
  }
  return [...best]
    .sort(([a], [b]) => a - b)
    .map(([ts, { door, cars, ages, row: [people, entered, left, ms] }]) => {
      const pct = Math.min(100, Math.round((ms / WINDOW_MS) * 1000) / 10);
      const line = (id: string, direction: string, count: number) => ({ id, class: "person" as const, direction, count, dwellP50: null, dwellP90: null });
      return {
        ts: new Date(ts).toISOString().replace(".000Z", "Z"),
        cameraOk: true, coveredPct: pct, framesPct: pct, fps: Math.round(fps * 10) / 10,
        counts: [line("sidewalk", "both", people), ...(door ? [line("door", "enter", entered), line("door", "leave", left)] : [])],
        people: ageRows(ages), cars: Object.entries(cars).map(([model, count]) => ({ model, state: "passing" as const, count })),
      };
    });
}
