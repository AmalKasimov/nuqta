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

/**
 * Самопроверка: чеки за месяц и прохожие, посчитанные вручную у обеих точек в одно и то же время.
 * Запас взят из открытых счётчиков пешеходов Мельбурна (места с 300–2500 прохожих с 10 до 20 ч): отношение двух мест
 * по 6 отрезкам в будний день и 6 в субботу в 95% случаев отличается от месячного не больше чем в 1,65 раза.
 */
const COUNT_ERROR = 1.65;
const MIN_COUNTED = 100;
export type Where = "street" | "inside" | "both" | "unclear" | "fewPeople";
export function where(checks: [weak: number, other: number], people: [weak: number, other: number]): Where | null {
  if (![...checks, ...people].every((x) => Number.isInteger(x) && x >= 0) || !checks[0] || !checks[1]) return null;
  if (Math.min(...people) < MIN_COUNTED) return "fewPeople";
  const flow = people[0] / people[1];
  const street = flow * COUNT_ERROR < 1, inside = (checks[0] / checks[1] / flow) * COUNT_ERROR < 1;
  return street && inside ? "both" : street ? "street" : inside ? "inside" : "unclear";
}
