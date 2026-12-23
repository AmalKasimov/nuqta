// Что прятать мозаикой сверх подтверждённых треков: лица и номера у всех найденных рамок, даже слабых (docs/13 §1).
import { groupOf, type Detection } from "./types";

/** С этой уверенности рамку скрываем, даже если трек ещё не подтверждён. */
export const HIDE_CONF = 0.15;
/**
 * Витрину целиком точная модель принимает за грузовик (уверенность 0,1–0,25), и мозаика закрывала треть кадра. Просто
 * не прятать слабые большие рамки нельзя: настоящая машина вплотную узнаётся так же неуверенно, и открылась бы часть
 * номеров. Поэтому смотрим второй раз на уменьшенный кадр: машина узнаётся уверенно, витрина пропадает
 * (замер — services/cv/README.md).
 */
const HUGE = 0.4;
const SURE = 0.35;
/** На втором взгляде машина занимает почти столько же; берём с запасом: сомнение — в пользу скрытия. */
const SEEN = 0.2;

const area = (d: Detection) => d.w * d.h;
const doubtful = (d: Detection) => groupOf(d.kind) === "vehicle" && area(d) >= HUGE && d.conf < SURE;

/** look — рамки того же кадра, уменьшенного вдвое. Не получилось посмотреть — прячем всё. */
export async function toHide(dets: Detection[], look: () => Promise<Detection[]>): Promise<Detection[]> {
  const found = dets.filter((d) => d.conf >= HIDE_CONF);
  if (!found.some(doubtful)) return found;
  const again = await look().catch(() => null);
  const vehicle = !again || again.some((d) => groupOf(d.kind) === "vehicle" && d.conf >= HIDE_CONF && area(d) >= SEEN);
  return vehicle ? found : found.filter((d) => !doubtful(d));
}
