// Доли моделей машин. Короткие имена — столбиками; «BYD Song Plus DM-i» под столбик не влезает, тогда строками.
import { Bars, type BarsProps } from "./Bars";
import { pct } from "./stats";

/** Столько букв помещается под столбиком на 390 px. */
const SHORT = 8;

export function CarModels({ cars, ...bars }: { cars: { model: string; share: number }[] } & Pick<BarsProps, "height" | "ariaLabel" | "gap" | "compact" | "highlight">) {
  if (cars.every((c) => c.model.length <= SHORT)) {
    return <Bars {...bars} values={cars.map((c) => c.share)} topLabels={cars.map((c) => `${pct(c.share)}%`)} labels={cars.map((c) => c.model)} />;
  }
  const top = Math.max(...cars.map((c) => c.share)) || 1;
  return (
    <ul aria-label={bars.ariaLabel} className="-mt-3 flex flex-col gap-2">
      {cars.map((c, i) => (
        <li key={c.model}>
          <p className="flex items-baseline justify-between gap-3 text-[14px] leading-5">
            <span className="min-w-0 [overflow-wrap:anywhere]">{c.model}</span>
            <span className="font-bold tabular-nums">{pct(c.share)}%</span>
          </p>
          <span aria-hidden className={`mt-0.5 block h-1.5 rounded-pill ${i === bars.highlight ? "bg-accent" : "bg-accent-soft"}`} style={{ width: `${(c.share / top) * 100}%` }} />
        </li>
      ))}
    </ul>
  );
}
