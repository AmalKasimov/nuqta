import { cx } from "./cn";

export interface SkeletonProps {
  shape?: "text" | "block" | "circle";
  width?: number | string;
  height?: number | string;
  lines?: number;
  className?: string;
}

const SHAPE = { text: "h-3 rounded-full", block: "h-20 w-full rounded-row", circle: "size-9 rounded-full" } as const;

/** Заглушка на время загрузки. Размер задаёт экран, чтобы контент не прыгал; пульсирует только прозрачность. */
export function Skeleton({ shape = "text", lines = 1, width, height, className }: SkeletonProps) {
  const bar = cx("nq-skeleton block bg-sunken", SHAPE[shape], className);
  if (shape !== "text" || lines <= 1) return <span aria-hidden="true" className={bar} style={{ width, height }} />;
  const rows = [...Array(lines).keys()];
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      {rows.map((row) => {
        const last = row === lines - 1;
        return <span key={row} className={bar} style={{ height, width: last ? "60%" : (width ?? "100%") }} />;
      })}
    </div>
  );
}
