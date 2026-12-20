"use client";
import { cx, useT } from "@nuqta/ui-kit";

export interface PinProps {
  score: number;
  /** Номер места в шорт-листе: круглый пин 28 px с номером, оценка остаётся в aria-label. */
  rank?: number;
  selected?: boolean;
  /** Не помещается рядом с более важным пином: точка вместо подписи (тап — выбрать, подпись появится). */
  compact?: boolean;
  /** Номер в списке (полноэкранная карта): виден и в свёрнутом пине. */
  n?: number;
  onClick?: () => void;
}

const SHADOW = "shadow-[0_2px_8px_color-mix(in_srgb,var(--color-ink)_18%,transparent)]";

/** Пин «N из 100». Выбранный: коралл и крупнее; остальные белые. Оценка всегда с подписью «из 100».
 *  С rank — кружок с номером, как в списке рядом: короткая метка не налезает на соседние пины. */
export function Pin({ score, rank, selected = false, compact = false, n, onClick }: PinProps) {
  const t = useT();
  const tone = selected ? "bg-accent text-on-accent" : "bg-surface text-ink";
  if (compact && !selected && rank === undefined && n !== undefined) {
    // Свёрнутый пин с номером: место из списка не должно превращаться в безымянное кольцо (QA 20.12).
    return (
      <button type="button" onClick={onClick} aria-label={t("map.pinRank", { r: n, n: score })} aria-pressed={false} className="relative flex size-7 items-center justify-center">
        <span aria-hidden="true" className={cx("flex size-6 items-center justify-center rounded-pill bg-surface text-[12px] font-bold tabular-nums text-ink ring-1 ring-line", SHADOW)}>
          {n}
        </span>
      </button>
    );
  }
  if (compact && !selected && rank === undefined) {
    return (
      <button type="button" onClick={onClick} aria-label={t("map.pinLabel", { n: score })} aria-pressed={false} className="relative -mb-1 flex size-6 items-center justify-center">
        <span aria-hidden="true" className={cx("size-3 rounded-pill bg-surface ring-2 ring-ink-2", SHADOW)} />
      </button>
    );
  }
  if (rank !== undefined) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={t("map.pinRank", { r: rank, n: score })}
        aria-pressed={selected}
        data-block={selected ? "map-pin-selected" : undefined}
        className={cx(
          "relative flex size-7 items-center justify-center rounded-pill text-[14px] font-bold tabular-nums ring-2 ring-surface transition-[transform,background-color,color] duration-200 ease-out",
          SHADOW,
          tone,
          selected && "z-10 scale-[1.15]",
        )}
      >
        {rank}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={n !== undefined ? t("map.pinRank", { r: n, n: score }) : t("map.pinLabel", { n: score })}
      aria-pressed={selected}
      data-block={selected ? "map-pin-selected" : undefined}
      className={cx(
        "relative flex h-7.5 items-center whitespace-nowrap rounded-pill px-3.5 text-[14px] font-semibold tabular-nums transition-[transform,background-color,color] duration-200 ease-out",
        SHADOW,
        selected ? "z-10 scale-105" : undefined,
        tone,
      )}
    >
      {n !== undefined && (
        <span aria-hidden="true" className={cx("-ml-1.5 mr-1.5 flex size-5 items-center justify-center rounded-pill text-[12px] font-bold", selected ? "bg-on-accent text-accent" : "bg-sunken text-ink")}>
          {n}
        </span>
      )}
      {t("map.pin", { n: score })}
      <span
        aria-hidden="true"
        className={cx("absolute -bottom-1 left-1/2 size-2.5 -translate-x-1/2 rotate-45 rounded-[2px]", selected ? "bg-accent" : "bg-surface")}
      />
    </button>
  );
}
