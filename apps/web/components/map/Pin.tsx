"use client";
import { cx, useT } from "@nuqta/ui-kit";

export interface PinProps {
  score: number;
  selected?: boolean;
  onClick?: () => void;
}

/** Пин «N из 100». Выбранный: коралл и крупнее; остальные белые. Оценка всегда с подписью «из 100». */
export function Pin({ score, selected = false, onClick }: PinProps) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("map.pinLabel", { n: score })}
      aria-pressed={selected}
      data-block={selected ? "map-pin-selected" : undefined}
      className={cx(
        "relative flex h-7.5 items-center whitespace-nowrap rounded-pill px-3.5 text-[14px] font-semibold tabular-nums shadow-[0_2px_8px_color-mix(in_srgb,var(--color-ink)_18%,transparent)] transition-[transform,background-color,color] duration-200 ease-out",
        selected ? "z-10 scale-105 bg-accent text-on-accent" : "bg-surface text-ink",
      )}
    >
      {t("map.pin", { n: score })}
      <span
        aria-hidden="true"
        className={cx("absolute -bottom-1 left-1/2 size-2.5 -translate-x-1/2 rotate-45 rounded-[2px]", selected ? "bg-accent" : "bg-surface")}
      />
    </button>
  );
}
