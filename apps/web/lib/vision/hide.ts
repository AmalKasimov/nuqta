// Что прятать мозаикой сверх подтверждённых треков: лица и номера у всех найденных рамок, даже слабых (docs/13 §1).
// Машину или человека вплотную, обрезанных краем кадра, модель на обычном входе не узнаёт, а издали узнаёт. Поэтому каждый кадр
// смотрим ещё два раза, мельче в 2 и в 4 раза, и до показа. Без этого было закрыто меньше половины номеров,
// а лица крупнее 0,45 высоты кадра почти не закрывались (замер — services/cv/README.md).
import { groupOf, type Detection } from "./types";

/** С этой уверенности рамку скрываем, даже если трек ещё не подтверждён. */
export const HIDE_CONF = 0.15;
/** Во сколько раз мельче смотрим и с какой доли кадра верим рамке машины и человека: мелкие видны и так, а издали они сливаются в одну. */
export const LOOKS = [{ scale: 2, vehicle: 0.05, person: 0.2 }, { scale: 4, vehicle: 0.1, person: 0.3 }] as const;
/** Витрину целиком точная модель принимает за грузовик (0,1–0,25). Огромную и сомнительную машину взгляд 1/2 должен подтвердить. */
const HUGE = 0.4;
const SURE = 0.35;
/** Сомнение — в пользу скрытия: подтверждает и слабая рамка вдвое меньше. */
const SEEN = 0.2;

const area = (d: Detection) => d.w * d.h;
const big = (dets: Detection[], group: "vehicle" | "person", min: number) => dets.filter((d) => groupOf(d.kind) === group && d.conf >= HIDE_CONF && area(d) >= min);

/** looks — рамки того же кадра в порядке LOOKS; null — посмотреть не удалось, тогда прячем всё сомнительное. */
export function toHide(dets: Detection[], looks: (Detection[] | null)[]): Detection[] {
  const half = looks[0];
  const confirmed = !half || big(half, "vehicle", SEEN).length > 0;
  const found = dets.filter((d) => d.conf >= HIDE_CONF && (confirmed || !(groupOf(d.kind) === "vehicle" && area(d) >= HUGE && d.conf < SURE)));
  return [...found, ...LOOKS.flatMap((l, i) => (["vehicle", "person"] as const).flatMap((g) => big(looks[i] ?? [], g, l[g])))];
}

/** Рамка бывает чуть уже человека: запас с каждой стороны. */
const MARGIN = 0.05;

/** Какую часть рамки человека сверху закрыть. Обрезан снизу кадром — стоит близко: чем шире рамка к высоте, тем больше в ней голова. */
function headShare(t: Detection, ratio: number) {
  if (t.y + t.h <= 0.97) return 0.24;
  const wide = (t.w * ratio) / t.h;
  return wide < 0.45 ? 0.5 : wide < 0.7 ? 0.7 : 1;
}

/** Области, где бывает лицо (верх рамки человека) и номер (рамка машины ниже капота), в долях кадра. ratio — ширина кадра к высоте.
 * top — камера смотрит сверху: человек лежит в кадре наискось, голова бывает у любого края рамки, поэтому скрываем его целиком и с запасом. */
export function hiddenArea(t: Detection, ratio: number, top = false) {
  if (top && t.kind === "person") {
    const x = Math.max(0, t.x - t.w * MARGIN), y = Math.max(0, t.y - t.h * MARGIN);
    return { x, y, w: Math.min(1, t.x + t.w * (1 + MARGIN)) - x, h: Math.min(1, t.y + t.h * (1 + MARGIN)) - y };
  }
  if (t.kind === "person") {
    const share = headShare(t, ratio);
    return { x: t.x, y: Math.max(0, t.y - t.h * 0.02), w: t.w, h: t.h * share };
  }
  if (t.kind === "bike") return null;
  // Номер бывает на 0,39–0,88 высоты рамки (services/cv/README.md), у обрезанной машины — до самого края.
  return { x: t.x, y: t.y + t.h * 0.35, w: t.w, h: t.h * 0.65 };
}
