// Разбор точки: на каком шаге (прошли мимо → вошли → купили) она отстаёт от другой точки того же владельца.
// Вывод делаем, только если разница больше случайной: иначе говорим, что её не видно.

type Check = { camera: number; hand: number };
/** check и door — сверка камеры: сколько прохожих и вошедших за одни и те же отрезки насчитали камера и человек. byCamera — числа взяты из таблицы камеры. */
export type Outlet = { passers: number; entered: number; checks: number; check?: Check; door?: Check; byCamera?: boolean };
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
/** unchecked — отстаёт вход или покупка, но вошедших по камере не сверили: это догадка, а не вывод. */
/** buysLess — чеков на прохожего меньше: для этого вошедшие не нужны, поэтому верно и без сверки двери. Если и прохожих надёжно меньше, не ставим: «людей хватает» было бы неправдой. */
export type Diagnosis = { steps: StepResult[]; loss: Step | null; unchecked: Step | null; buysLess: boolean };
export type Problem = "invalid" | "few" | "checkBoth" | "checkFew" | "needCheck" | "needDoor";

/** Запас сверх чистой случайности: разные часы и дни, ошибка счёта. Допущение, подобранное на модели, не измерено в Ташкенте. */
export const SPREAD = 0.15;
/** Ниже этого интервал уже ненадёжен. Выше малость данных учитывает сам интервал: он становится шире. */
export const MIN_ENTERED = 20;
export const MIN_CHECKS = 5;
/** Меньше прохожих в ручной сверке ничего не говорят о камере. */
export const MIN_HAND = 50;
/** Вошедших мало, поэтому порог ниже: неточность такой сверки сама расширяет интервал. */
export const MIN_DOOR = 10;
const Z = 1.96;

const whole = (x: number) => Number.isInteger(x) && x >= 0;

export function diagnose(weak: Outlet, other: Outlet): Diagnosis | Problem {
  for (const o of [weak, other]) {
    if (![o.passers, o.entered, o.checks].every(whole) ) return "invalid";
  }
  if ([weak, other].some((o) => o.entered < MIN_ENTERED || o.checks < MIN_CHECKS)) return "few";

  // Камеры на двух точках пропускают разную долю прохожих. Без поправки эта разница выглядит как потеря на входе.
  if (!weak.check !== !other.check) return "checkBoth";
  // Без сверки числа камеры ничего не говорят даже о прохожих: каждая камера теряет свою долю.
  if (!weak.check && [weak, other].some((o) => o.byCamera || o.door)) return "needCheck";
  for (const { check } of [weak, other]) {
    if (!check) continue;
    if (![check.camera, check.hand].every(whole)) return "checkBoth";
    if (check.hand < MIN_HAND || check.camera < MIN_HAND / 2) return "checkFew";
  }
  const doorOk = [weak, other].every(({ door: d }) => d && [d.camera, d.hand].every(whole) && d.hand >= MIN_DOOR && d.camera >= MIN_DOOR / 2);
  const scale = (c?: Check) => (c ? c.hand / c.camera : 1);
  const doubt = (c?: Check) => (c ? (Math.abs(c.hand - c.camera) + 1) / (c.hand * c.camera) : 0);
  const [dw, dof] = doorOk ? [weak.door, other.door] : [];
  const kw = scale(weak.check), ko = scale(other.check), ew = scale(dw), eo = scale(dof);
  if (weak.entered * ew > weak.passers * kw || other.entered * eo > other.passers * ko) return "invalid";
  // Чеков больше, чем вошедших: при ручном счёте это ошибка ввода, а несверенная камера могла просто потерять людей у двери.
  const lost = weak.checks > weak.entered * ew || other.checks > other.entered * eo;
  if (lost && (!weak.check || doorOk)) return "invalid";
  const checked = doubt(weak.check) + doubt(other.check);
  const doors = doubt(dw) + doubt(dof);

  const step = (s: Step, a: number, n: number | null, b: number, m: number | null, fix: [number, number] = [1, 1], extra = 0): StepResult => {
    const w = (n === null ? a : a / n) * fix[0];
    const o = (m === null ? b : b / m) * fix[1];
    const noise = (x: number, of: number | null) => Math.max(0, 1 / x - (of === null ? 0 : 1 / of));
    const se = Math.sqrt(noise(a, n) + noise(b, m) + extra + SPREAD ** 2);
    const ratio = w / o;
    const high = ratio * Math.exp(Z * se);
    return { step: s, weak: w, other: o, ratio, low: ratio * Math.exp(-Z * se), high, behind: high < 1 };
  };
  const steps = [
    step("passers", weak.passers, null, other.passers, null, [kw, ko], checked),
    step("entry", weak.entered, weak.passers, other.entered, other.passers, [ew / kw, eo / ko], checked + doors),
    step("purchase", weak.checks, weak.entered, other.checks, other.entered, [1 / ew, 1 / eo], doors),
  ];
  const worst = steps.filter((x) => x.behind).sort((a, b) => a.ratio - b.ratio)[0];
  // Камера теряет и вошедших, причём по-разному. Без сверки двери эта разница выглядит как потеря на входе или на кассе.
  const unchecked = weak.check && !doorOk && worst && worst.step !== "passers" ? worst.step : null;
  const buysLess = step("purchase", weak.checks, weak.passers, other.checks, other.passers, [1 / kw, 1 / ko], checked).behind && !steps[0]!.behind;
  if (lost && !buysLess && worst?.step !== "passers") return "needDoor";
  return { steps, buysLess, loss: unchecked ? null : (worst?.step ?? null), unchecked };
}

/** Сколько чеков было бы за те же часы, если бы отстающий шаг был как у второй точки. Размер разрыва, а не прогноз. */
export function gap(d: Diagnosis, checks: number): { from: number; to: number } | null {
  const s = d.steps.find((x) => x.step === d.loss);
  return s ? { from: Math.round(checks / s.high), to: Math.round(checks / s.low) } : null;
}
