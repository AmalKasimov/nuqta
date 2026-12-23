// Стоит ли замерять: по чекам двух точек за один месяц, ещё до выезда.
// Пороги из модели (1 000 прохожих в день, 3 дня, ручная сверка): при чеках вдвое меньше шаг находится в 55–98% случаев,
// при 0,6 — в 37–86%, при 0,7 — в 25–57%. Это расчёт, а не замер.

export type Worth = "yes" | "maybe" | "no" | "notWeaker" | "few";
/** На таком числе чеков в месяц отношение само по себе случайно. */
const MIN_MONTH = 100;

export function worth(weak: number, other: number): Worth | null {
  if (![weak, other].every((x) => Number.isInteger(x) && x >= 0)) return null;
  if (other < MIN_MONTH) return "few";
  const ratio = weak / other;
  if (ratio >= 1) return "notWeaker";
  if (ratio <= 0.5) return "yes";
  return ratio <= 0.6 ? "maybe" : "no";
}
