"use client";
import { cx, useT } from "@nuqta/ui-kit";
import { bandKind, type BandKind } from "./band";

/** Цвет полосы оценки (хорошо / средне / плохо, как у Lighthouse), только токены. */
export const BAND_TONE: Record<BandKind, { dot: string; ink: string }> = {
  strong: { dot: "bg-success", ink: "text-success-ink" },
  ok: { dot: "bg-accent", ink: "text-accent-ink" },
  risky: { dot: "bg-accent", ink: "text-accent-ink" },
  weak: { dot: "bg-danger", ink: "text-danger" },
};

/** Крупная оценка справа: подпись «Оценка», «74» и «из 100» — видно и слышно «Оценка 74 из 100». */
export function ScoreMark({ score, size = "md", className }: { score: number; size?: "md" | "lg"; className?: string }) {
  const t = useT();
  return (
    <span className={cx("flex shrink-0 flex-col items-end", className)}>
      <span className="sr-only">{t("chat.score", { n: score })}</span>
      <span aria-hidden="true" className="mb-1 text-[12px] leading-none text-ink-3">{t("chat.shortlist.scoreLabel")}</span>
      <span aria-hidden="true" className={cx("font-semibold leading-none tracking-[-0.02em] tabular-nums text-ink", size === "lg" ? "text-[32px]" : "text-[24px]")}>
        {score}
      </span>
      <span aria-hidden="true" className="mt-1 text-[12px] leading-none text-ink-3">{t("chat.shortlist.of100")}</span>
    </span>
  );
}

/** Оценка словом с точкой цвета полосы: «● Сильное место»; лучшее в списке — «● Лучший вариант · сильное место». */
export function BandLabel({ score, verdict, best = false, className }: { score: number; verdict?: string; best?: boolean; className?: string }) {
  const t = useT();
  const band = bandKind(score, verdict);
  return (
    <span className={cx("flex items-center gap-1.5 text-[13px] font-medium leading-[18px]", BAND_TONE[band].ink, className)}>
      <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-pill", BAND_TONE[band].dot)} />
      {best ? t("chat.shortlist.bestBand", { band: t(`chat.shortlist.bandLower.${band}`) }) : t(`chat.shortlist.band.${band}`)}
    </span>
  );
}
