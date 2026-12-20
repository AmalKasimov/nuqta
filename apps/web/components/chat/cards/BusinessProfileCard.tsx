"use client";
import { Button, useT } from "@nuqta/ui-kit";
import type { Card } from "@nuqta/contracts";
import { CardEnter } from "@/components/motion";
import { useChatActions } from "../ChatActions";
import { CardShell } from "./Shell";

type Bp = Extract<Card, { type: "business_profile" }>;

/** Профиль бизнеса (amal-patch-02, docs/11 §4): ответы, вывод «кто клиент», что проверит камера. */
export function BusinessProfileCard({ card }: { card: Bp }) {
  const t = useT();
  const { onAction, busy } = useChatActions();
  const p = card.profile;
  const edit = p.actions.find((a) => a.kind === "edit_field");
  const next = p.actions.find((a) => a.kind === "offer_measure");
  return (
    <CardShell label={p.title} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-[13px] font-medium uppercase tracking-wide text-ink-3">{t("chat.profile.label")}</p>
        <p className="text-[22px] font-bold leading-tight">{p.title}</p>
      </div>
      <dl className="flex flex-col gap-2">
        {p.facts.map((f, i) => (
          <CardEnter key={f.key} index={i}>
            <div className="flex items-baseline justify-between gap-3 text-[15px]">
              <dt className="text-ink-2">{f.label}</dt>
              <dd className="text-right font-medium">
                {f.value}
                {f.assumed && <span className="ml-1.5 text-[13px] font-normal text-ink-3">· {t("chat.profile.assumed")}</span>}
              </dd>
            </div>
          </CardEnter>
        ))}
      </dl>
      <p className="rounded-row bg-accent-soft px-4 py-3 text-[15px] leading-snug">{p.audienceHint}</p>
      {p.whatCameraChecks.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[15px] font-medium">{t("chat.profile.checks")}</p>
          <ul className="flex flex-col gap-1 text-[15px] text-ink-2">
            {p.whatCameraChecks.map((c) => (
              <li key={c} className="flex gap-2"><span aria-hidden className="text-accent">•</span>{c}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {next && <Button size="lg" fullWidth disabled={busy} onClick={() => onAction(next, t("chat.profile.order"))}>{t("chat.profile.order")}</Button>}
        {edit && <Button variant="ghost" disabled={busy} onClick={() => onAction(edit, t("chat.profile.edit"))} className="self-center">{t("chat.profile.edit")}</Button>}
      </div>
    </CardShell>
  );
}
