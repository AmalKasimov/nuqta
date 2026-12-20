"use client";
// Шапка вложенного экрана замера: стрелка «назад», заголовок, подзаголовки.
import type { ReactNode } from "react";
import { IconButton, useT } from "@nuqta/ui-kit";
import { BackIcon } from "@/components/icons";
import { useBack } from "@/lib/app/back";

/**
 * parent — родительский экран: туда (заменой записи), если истории внутри приложения нет (вход по ссылке, перезагрузка).
 * Есть история — обычный шаг назад. Никогда не push: иначе аналитика → замер → «назад» → снова аналитика (QA 20.12).
 */
export function MeasureHeader({ title, lines, parent, align = "center", badge }: { title: ReactNode; lines: ReactNode[]; parent?: string; align?: "center" | "left"; badge?: ReactNode }) {
  const t = useT();
  const center = align === "center";
  const goBack = useBack(parent);
  return (
    <header data-block="measure-header" className="relative flex items-start gap-2">
      <IconButton icon={<BackIcon />} label={t("measure.back")} onClick={goBack} className="-ml-2.5 shrink-0" />
      <div className={`min-w-0 flex-1 ${center ? "pr-9 text-center" : ""}`}>
        <h1 className={center ? "text-[18px] font-bold leading-[22px]" : "text-[24px] font-bold leading-7"}>{title}</h1>
        {lines.map((l, i) => (
          <p key={i} className={center ? "text-[13px] leading-4 text-ink-2" : "text-[14px] leading-5 text-ink-2"}>
            {l}
            {/* Демо-метка компактно, в конце последней строки, а не отдельной строкой. */}
            {badge && i === lines.length - 1 && <span className="ml-1.5 inline-flex align-middle">{badge}</span>}
          </p>
        ))}
        {badge && lines.length === 0 && <div className={`mt-1 flex ${center ? "justify-center" : ""}`}>{badge}</div>}
      </div>
    </header>
  );
}
