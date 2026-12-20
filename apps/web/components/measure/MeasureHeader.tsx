"use client";
// Шапка вложенного экрана замера: стрелка «назад», заголовок, подзаголовки.
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { IconButton, useT } from "@nuqta/ui-kit";
import { BackIcon } from "@/components/icons";
import { routes } from "@/lib/app/routes";

export function MeasureHeader({ title, lines, back, align = "center", badge }: { title: ReactNode; lines: ReactNode[]; back?: string; align?: "center" | "left"; badge?: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const goBack = () => {
    if (back) router.push(back);
    else if (window.history.length > 1) router.back();
    else router.push(routes.home());
  };
  return (
    <header data-block="measure-header" className="relative flex min-h-14 items-start gap-2 pt-2">
      <IconButton icon={<BackIcon />} label={t("measure.back")} onClick={goBack} className="-ml-2.5 shrink-0" />
      <div className={`min-w-0 flex-1 pt-1.5 ${align === "center" ? "pr-9 text-center" : ""}`}>
        <h1 className={align === "center" ? "text-[22px] font-bold" : "text-[30px] font-bold"}>{title}</h1>
        {lines.map((l, i) => (
          <p key={i} className="text-[15px] text-ink-2">
            {l}
          </p>
        ))}
        {badge && <div className={`mt-1.5 flex ${align === "center" ? "justify-center" : ""}`}>{badge}</div>}
      </div>
    </header>
  );
}
