"use client";
import { motion } from "motion/react";
import { press, useT } from "@nuqta/ui-kit";
import type { Card } from "@nuqta/contracts";
import { useChatActions } from "../ChatActions";
import { districtLabel } from "../format";

type Pa = Extract<Card, { type: "parsed" }>;

/** «Понял так»: что бот извлёк из запроса. Тап по полю = edit_field {key}. */
export function ParsedCard({ card }: { card: Pa }) {
  const t = useT();
  const { onAction, busy } = useChatActions();
  if (!card.fields.length) return null;
  const show = (key: string, v: string | number | string[]): string => {
    if (Array.isArray(v)) return v.map((d) => districtLabel(t, d)).join(", ");
    if (key === "format") {
      const k = `chat.format.${v}`;
      return t(k) === k ? String(v) : t(k);
    }
    if (key === "hours") {
      const k = `chat.hours.${v}`;
      return t(k) === k ? String(v) : t(k);
    }
    if (key === "rent_max_usd") return t("chat.parsed.rentMax", { n: v });
    if (key === "budget_usd") return t("chat.parsed.budget", { n: v });
    return String(v);
  };
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[13px] font-medium uppercase tracking-wide text-ink-3">{t("chat.parsed.title")}</p>
      <div className="flex flex-wrap gap-2">
        {card.fields.map((f) => {
          const name = t(`chat.parsed.${f.key}`);
          return (
            <motion.button
              key={f.key}
              type="button"
              disabled={busy}
              aria-label={t("chat.parsed.edit", { field: name })}
              onClick={() => onAction({ kind: "edit_field", payload: { key: f.key } }, `${t("chat.action.edit_field")}: ${name}`)}
              className="inline-flex h-10 items-center gap-1.5 rounded-pill bg-sunken px-4 text-[15px] disabled:opacity-60"
              {...press}
            >
              <span className="text-ink-2">{name}</span>
              <span className="font-medium">{show(f.key, f.value)}</span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}
