// Разбор точки: на каком шаге (прошли мимо → вошли → купили) она отстаёт от другой точки того же владельца.
// Вывод делаем, только если разница больше случайной: иначе говорим, что её не видно.

/** check — сверка камеры: сколько прохожих за одни и те же отрезки насчитали камера и человек. */
export type Outlet = { passers: number; entered: number; checks: number; check?: { camera: number; hand: number } };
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
export type Problem = "invalid" | "few" | "checkBoth" | "checkFew";

/** Запас сверх чистой случайности: разные часы и дни, ошибка счёта. Допущение, подобранное на модели, не измерено в Ташкенте. */
export const SPREAD = 0.15;
/** Ниже этого интервал уже ненадёжен. Выше малость данных учитывает сам интервал: он становится шире. */
export const MIN_ENTERED = 20;
export const MIN_CHECKS = 5;
/** Меньше прохожих в ручной сверке ничего не говорят о камере. */
export const MIN_HAND = 50;
const Z = 1.96;

const whole = (x: number) => Number.isInteger(x) && x >= 0;

export function diagnose(weak: Outlet, other: Outlet): Diagnosis | Problem {
  for (const o of [weak, other]) {
    if (![o.passers, o.entered, o.checks].every(whole) || o.entered > o.passers || o.checks > o.entered) return "invalid";
  }
  if ([weak, other].some((o) => o.entered < MIN_ENTERED || o.checks < MIN_CHECKS)) return "few";

  // Камеры на двух точках пропускают разную долю прохожих. Без поправки эта разница выглядит как потеря на входе.
  if (!weak.check !== !other.check) return "checkBoth";
  for (const { check } of [weak, other]) {
    if (!check) continue;
    if (![check.camera, check.hand].every(whole)) return "checkBoth";
    if (check.hand < MIN_HAND || check.camera < MIN_HAND / 2) return "checkFew";
  }
  const scale = ({ check: c }: Outlet) => (c ? c.hand / c.camera : 1);
  const doubt = ({ check: c }: Outlet) => (c ? (Math.abs(c.hand - c.camera) + 1) / (c.hand * c.camera) : 0);
  const kw = scale(weak), ko = scale(other);
  if (weak.entered > weak.passers * kw || other.entered > other.passers * ko) return "invalid";
  const checked = doubt(weak) + doubt(other);

  const step = (s: Step, a: number, n: number | null, b: number, m: number | null, fix: [number, number] = [1, 1], extra = 0): StepResult => {
    const w = (n === null ? a : a / n) * fix[0];
    const o = (m === null ? b : b / m) * fix[1];
    const noise = (x: number, of: number | null) => 1 / x - (of === null ? 0 : 1 / of);
    const se = Math.sqrt(noise(a, n) + noise(b, m) + extra + SPREAD ** 2);
    const ratio = w / o;
    const high = ratio * Math.exp(Z * se);
    return { step: s, weak: w, other: o, ratio, low: ratio * Math.exp(-Z * se), high, behind: high < 1 };
  };
  const steps = [
    step("passers", weak.passers, null, other.passers, null, [kw, ko], checked),
    step("entry", weak.entered, weak.passers, other.entered, other.passers, [1 / kw, 1 / ko], checked),
    step("purchase", weak.checks, weak.entered, other.checks, other.entered),
  ];
  const worst = steps.filter((x) => x.behind).sort((a, b) => a.ratio - b.ratio)[0];
  return { steps, loss: worst?.step ?? null };
}

/** Сколько чеков было бы за те же часы, если бы отстающий шаг был как у второй точки. Размер разрыва, а не прогноз. */
export function gap(d: Diagnosis, checks: number): { from: number; to: number } | null {
  const s = d.steps.find((x) => x.step === d.loss);
  return s ? { from: Math.round(checks / s.high), to: Math.round(checks / s.low) } : null;
}
