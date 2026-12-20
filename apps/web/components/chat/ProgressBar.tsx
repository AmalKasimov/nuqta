"use client";
import { useT } from "@nuqta/ui-kit";

/** Прогресс интервью: сегменты = total из события slots, закрашено filled. Заливка едет scaleX (200–300 мс). */
export function ProgressBar({ filled, total }: { filled: number; total: number }) {
  const t = useT();
  return (
    <div
      data-block="progress"
      role="progressbar"
      aria-label={t("chat.progress", { filled, total })}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={filled}
      className="flex gap-2"
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="relative h-[7px] flex-1 overflow-hidden rounded-pill bg-sunken">
          <span
            className="absolute inset-0 origin-left rounded-pill bg-accent transition-transform duration-300 ease-out"
            style={{ transform: `scaleX(${i < filled ? 1 : 0})`}}
          />
        </span>
      ))}
    </div>
  );
}
