// Отчёт для владельца из готового разбора: те же числа и тот же вывод, ничего сверх того, что посчитал diagnose().
import { MIN_DOOR, type Diagnosis, type Outlet, type Step } from "./diagnose";

/** lags — надёжно отстаёт; ahead — надёжно лучше; same — разницы не видно; check — без сверки двери судить рано. */
export type Mark = "lags" | "ahead" | "same" | "check";
export type Cell = { value: number; people: number };
export type Row = { step: Step; weak: Cell; other: Cell; mark: Mark };
export type Plan = Step | "none" | "unchecked";
export type Report = {
  rows: Row[];
  plan: Plan;
  /** Сверка камеры человеком: сколько из скольких нашла камера у слабой и у второй точки. */
  passers: [weak: NonNullable<Outlet["check"]>, other: NonNullable<Outlet["check"]>] | null;
  door: [weak: NonNullable<Outlet["door"]>, other: NonNullable<Outlet["door"]>] | null;
};
/** Сколько пунктов «Что делать» у каждого вывода. */
export const PLAN_STEPS: Record<Plan, number> = { passers: 3, entry: 4, purchase: 4, none: 2, unchecked: 2 };

const doorDone = (o: Outlet) => !!o.door && o.door.hand >= MIN_DOOR && o.door.camera >= MIN_DOOR / 2;

export function report(d: Diagnosis, weak: Outlet, other: Outlet): Report {
  const door = weak.door && other.door && doorDone(weak) && doorDone(other) ? ([weak.door, other.door] as [NonNullable<Outlet["door"]>, NonNullable<Outlet["door"]>]) : null;
  const byCamera = !!weak.check && !!other.check;
  const [passed, entry] = d.steps;
  const people = (side: "weak" | "other", step: Step) =>
    step === "passers" ? passed![side] : step === "entry" ? passed![side] * entry![side] : side === "weak" ? weak.checks : other.checks;
  const rows = d.steps.map((s): Row => ({
    step: s.step,
    weak: { value: s.weak, people: Math.round(people("weak", s.step)) },
    other: { value: s.other, people: Math.round(people("other", s.step)) },
    // Камера теряет вошедших по-своему на каждой точке: без сверки двери доли входа и покупки не сравниваем.
    mark: s.step !== "passers" && byCamera && !door ? "check" : s.behind ? "lags" : s.low > 1 ? "ahead" : "same",
  }));
  return { rows, plan: d.unchecked ? "unchecked" : (d.loss ?? "none"), passers: byCamera ? [weak.check!, other.check!] : null, door };
}
