"use client";
import { Badge, Button, useT } from "@nuqta/ui-kit";
import type { Card } from "@nuqta/contracts";
import { AnimatedBars } from "@/components/motion";
import { useChatActions } from "../ChatActions";
import { factValue } from "../format";
import { FactList, Sources } from "./FactList";
import { CardShell } from "./Shell";

type R = Extract<Card, { type: "measure_result" }>;
/** sparkline по контракту — часы с 7:00 (docs/08 MeasureSummary). */
const FIRST_HOUR = 7;

/**
 * Результат замера: поток в будний день, мини-график по часам с пиком, факты; demo — метка.
 * В чате места (S8) — компактно, как на рефе: цифра, подпись, график; полная карточка — S10 по «Подробнее о замере».
 */
export function MeasureResultCard({ card }: { card: R }) {
  const t = useT();
  const { onAction, inThread } = useChatActions();
  const s = card.summary;
  const open = () => onAction({ kind: "open_measurement", payload: { measurementId: card.measurementId } });
  if (inThread) {
    const hours = s.sparkline.map((_, i) => String(FIRST_HOUR + i));
    return (
      <CardShell label={s.passersWeekday.label} pad="p-4" className="flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <p className="text-[24px] font-bold leading-7 tabular-nums">{factValue(s.passersWeekday)}</p>
            <p className="text-[15px] leading-5 text-ink-2">{s.passersWeekday.label}</p>
          </div>
          {s.demo && <Badge variant="neutral">{t("shell.demo")}</Badge>}
        </div>
        {s.sparkline.length > 0 && (
          <div className="pt-5">
            <AnimatedBars values={s.sparkline} labels={hours} everyLabel tone="accent" peakLabel={t("chat.measure.peak", { v: String(s.peak.value) })} height={78} ariaLabel={t("chat.measure.chart")} />
          </div>
        )}
        <button type="button" onClick={open} className="self-start text-[14px] font-medium leading-5 text-ink-2 underline underline-offset-4 hover:text-ink">
          {t("chat.measure.open")}
        </button>
      </CardShell>
    );
  }
  const labels = s.sparkline.map((_, i) => (i % 2 === 0 ? String(FIRST_HOUR + i) : ""));
  const facts = [s.passersWeekend, s.foodClusterShare].filter((f): f is NonNullable<typeof f> => !!f);
  return (
    <CardShell label={s.passersWeekday.label} className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <p className="text-[28px] font-bold leading-tight tabular-nums">{factValue(s.passersWeekday)}</p>
          <p className="text-[15px] text-ink-2">{s.passersWeekday.label}</p>
        </div>
        {s.demo && <Badge variant="neutral">{t("shell.demo")}</Badge>}
      </div>
      {s.sparkline.length > 0 && (
        <div className="pt-6">
          <AnimatedBars values={s.sparkline} labels={labels} peakLabel={t("chat.measure.peak", { v: String(s.peak.value) })} height={120} ariaLabel={t("chat.measure.chart")} />
        </div>
      )}
      <FactList facts={facts} />
      <Button variant="dark" size="lg" fullWidth onClick={open}>
        {t("chat.measure.open")}
      </Button>
      <Sources facts={[s.passersWeekday, s.peak, ...facts]} label={t("chat.place.sources")} />
    </CardShell>
  );
}
