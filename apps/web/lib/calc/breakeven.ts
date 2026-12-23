// Сколько чеков нужно точке, чтобы не уйти в минус, и какую аренду она выдержит.
// Все входные числа вводит владелец: ни балла, ни медиан аренды здесь нет.

export type CalcInput = {
  /** Средний чек, сум. */
  check: number;
  /** Себестоимость и налог с оборота, % от чека. */
  costPct: number;
  taxPct: number;
  /** В месяц, сум. */
  rent: number;
  staff: number;
  other: number;
  daysOpen: number;
  /** Прохожих в день у нового места. */
  passers?: number | null;
  /** Работающая точка владельца: чеков и прохожих в день. */
  ownChecks?: number | null;
  ownPassers?: number | null;
};

export type Verdict = "holds" | "thin" | "fails";
export type CalcResult = {
  /** Остаётся с одного чека после себестоимости и налога, сум. */
  perCheck: number;
  checksPerDay: number;
  /** Сколько чеков понадобится, если аренду поднимут в полтора раза и вдвое. */
  rentUp: { x: 1.5 | 2; checksPerDay: number }[];
  /** Доля прохожих, которая должна купить (0–1). */
  needShare: number | null;
  /** Сравнение с работающей точкой: есть, только когда известны прохожие в обоих местах. */
  own: { share: number; expected: number; cautious: number; maxRent: number; verdict: Verdict } | null;
};

/** Осторожный сценарий: покупает на 30% меньше прохожих, чем у работающей точки. Допущение для проверки запаса, не погрешность замера. */
export const CAUTION = 0.3;

const pos = (x: number | null | undefined): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
const nonNeg = (x: number) => Number.isFinite(x) && x >= 0;

/** null — данных не хватает или чек не покрывает себестоимость: числа в этом случае не показываем. */
export function breakeven(i: CalcInput): CalcResult | null {
  if (!pos(i.check) || !pos(i.daysOpen) || i.daysOpen > 31) return null;
  if (![i.costPct, i.taxPct, i.rent, i.staff, i.other].every(nonNeg)) return null;
  const perCheck = i.check * (1 - (i.costPct + i.taxPct) / 100);
  if (perCheck <= 0) return null;
  const perMonth = perCheck * i.daysOpen;
  // Округляем вверх; 1e-9 снимает хвост двоичной дроби, чтобы ровно 40 не стало 41.
  const needAt = (rent: number) => (rent + i.staff + i.other) / perMonth;
  const up = (x: number) => Math.ceil(x - 1e-9);
  const need = needAt(i.rent);
  const checksPerDay = up(need);

  let own: CalcResult["own"] = null;
  if (pos(i.passers) && pos(i.ownChecks) && pos(i.ownPassers) && i.ownChecks <= i.ownPassers) {
    const share = i.ownChecks / i.ownPassers;
    const raw = share * i.passers;
    const low = raw * (1 - CAUTION);
    own = {
      share,
      expected: Math.floor(raw + 1e-9),
      cautious: Math.floor(low + 1e-9),
      // Потолок аренды считаем по осторожному сценарию: выше него запас уже съеден.
      maxRent: Math.max(0, Math.floor((low * perMonth - i.staff - i.other) / 100_000 + 1e-9) * 100_000),
      verdict: low + 1e-9 >= need ? "holds" : raw + 1e-9 >= need ? "thin" : "fails",
    };
  }
  return { perCheck: Math.round(perCheck), checksPerDay, rentUp: ([1.5, 2] as const).map((x) => ({ x, checksPerDay: up(needAt(i.rent * x)) })), needShare: pos(i.passers) ? checksPerDay / i.passers : null, own };
}

const KEYS = ["check", "costPct", "taxPct", "rent", "staff", "other", "daysOpen", "passers", "ownChecks", "ownPassers"] as const;
export type CalcKey = (typeof KEYS)[number];
export type CalcForm = Record<CalcKey, string>;

/** Ссылка на расчёт: числа лежат после «#», поэтому на сервер и в его журналы они не уходят. */
export const toHash = (f: CalcForm) => `#c=${KEYS.map((k) => parseNum(f[k]) ?? "").join("_")}`;
export function fromHash(hash: string): CalcForm | null {
  const m = /^#c=([\d._]+)$/.exec(hash);
  const parts = m?.[1]?.split("_");
  if (!parts || parts.length !== KEYS.length || parts.some((p) => p.length > 12 || (p !== "" && !Number.isFinite(Number(p))))) return null;
  return Object.fromEntries(KEYS.map((k, n) => [k, parts[n]!])) as CalcForm;
}

/** «35 000», «2,5» → число; пусто или мусор → null. */
export function parseNum(s: string): number | null {
  const t = s.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
export function toInput(f: CalcForm): CalcInput {
  const n = (k: CalcKey) => parseNum(f[k]);
  const req = (k: CalcKey) => n(k) ?? NaN;
  return { check: req("check"), costPct: req("costPct"), taxPct: req("taxPct"), rent: req("rent"), staff: req("staff"), other: req("other"), daysOpen: req("daysOpen"), passers: n("passers"), ownChecks: n("ownChecks"), ownPassers: n("ownPassers") };
}
