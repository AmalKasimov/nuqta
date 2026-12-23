// Разбор точки: на каком шаге (прошли мимо → вошли → купили) она отстаёт от другой точки того же владельца.
// Вывод делаем, только если разница больше случайной: иначе говорим, что её не видно.

export type Outlet = { passers: number; entered: number; checks: number };
export type Step = "passers" | "entry" | "purchase";
export type StepResult = {
  step: Step;
  /** Доля шага у слабой и у второй точки; для прохожих — само число людей. */
  weak: number;
  other: number;
  /** Слабая к второй, с границами 95% интервала. */
  ratio: number;
  low: number;
  high: number;
  behind: boolean;
};
export type Diagnosis = { steps: StepResult[]; loss: Step | null };
export type Problem = "invalid" | "few";

/** Запас сверх чистой случайности: разные часы и дни, ошибка счёта. Допущение, подобранное на модели, не измерено в Ташкенте. */
export const SPREAD = 0.15;
/** Ниже этого интервал уже ненадёжен. Выше малость данных учитывает сам интервал: он становится шире. */
export const MIN_ENTERED = 20;
export const MIN_CHECKS = 5;
const Z = 1.96;

const whole = (x: number) => Number.isInteger(x) && x >= 0;

export function diagnose(weak: Outlet, other: Outlet): Diagnosis | Problem {
  for (const o of [weak, other]) {
    if (![o.passers, o.entered, o.checks].every(whole) || o.entered > o.passers || o.checks > o.entered) return "invalid";
  }
  if ([weak, other].some((o) => o.entered < MIN_ENTERED || o.checks < MIN_CHECKS)) return "few";

  const step = (s: Step, a: number, n: number | null, b: number, m: number | null): StepResult => {
    const w = n === null ? a : a / n;
    const o = m === null ? b : b / m;
    const noise = (x: number, of: number | null) => 1 / x - (of === null ? 0 : 1 / of);
    const se = Math.sqrt(noise(a, n) + noise(b, m) + SPREAD ** 2);
    const ratio = w / o;
    const high = ratio * Math.exp(Z * se);
    return { step: s, weak: w, other: o, ratio, low: ratio * Math.exp(-Z * se), high, behind: high < 1 };
  };
  const steps = [
    step("passers", weak.passers, null, other.passers, null),
    step("entry", weak.entered, weak.passers, other.entered, other.passers),
    step("purchase", weak.checks, weak.entered, other.checks, other.entered),
  ];
  const worst = steps.filter((x) => x.behind).sort((a, b) => a.ratio - b.ratio)[0];
  return { steps, loss: worst?.step ?? null };
}
