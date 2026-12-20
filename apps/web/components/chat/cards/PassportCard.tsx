"use client";
import { Button, formatInt, useT } from "@nuqta/ui-kit";
import type { Card } from "@nuqta/contracts";
import { useChatActions } from "../ChatActions";
import { FactList } from "./FactList";
import { CardShell } from "./Shell";

type Pp = Extract<Card, { type: "passport" }>;

/** Паспорт помещения в ленте: название, площадь, дата, факты; «Открыть паспорт» → S12. */
export function PassportCard({ card }: { card: Pp }) {
  const t = useT();
  const { onAction } = useChatActions();
  const p = card.passport;
  return (
    <CardShell label={p.title} className="flex flex-col gap-3">
      <p className="text-[22px] font-bold leading-tight">{p.title}</p>
      <dl className="flex gap-6 text-[15px]">
        <div>
          <dt className="text-ink-2">{t("chat.passport.areaLabel")}</dt>
          <dd className="font-medium tabular-nums">{t("chat.passport.area", { n: formatInt(p.areaM2) })}</dd>
        </div>
        <div>
          <dt className="text-ink-2">{t("chat.passport.freeFrom")}</dt>
          <dd className="font-medium">{p.freeFrom}</dd>
        </div>
      </dl>
      <FactList facts={p.facts} />
      <Button size="lg" fullWidth onClick={() => onAction({ kind: "share_passport", payload: { passportId: p.passportId } })}>
        {t("chat.passport.open")}
      </Button>
    </CardShell>
  );
}
