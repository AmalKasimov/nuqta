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

/** Результат замера: поток в будний день, мини-график по часам с пиком, факты; demo — метка. */
export function MeasureResultCard({ card }: { card: R }) {
  const t = useT();
  const { onAction } = useChatActions();
  const s = card.summary;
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
      <Button variant="dark" size="lg" fullWidth onClick={() => onAction({ kind: "open_measurement", payload: { measurementId: card.measurementId } })}>
        {t("chat.measure.open")}
      </Button>
      <Sources facts={[s.passersWeekday, s.peak, ...facts]} label={t("chat.place.sources")} />
    </CardShell>
  );
}
