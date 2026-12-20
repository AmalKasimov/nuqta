"use client";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { IconButton, useT } from "@nuqta/ui-kit";
import { BackIcon } from "@/components/icons";
import { routes } from "@/lib/app/routes";

/** Шапка вложенного экрана: «назад», заголовок по центру (+ подзаголовок), слот справа. Высота 56+. */
export function ScreenHeader({ title, subtitle, right }: { title?: string; subtitle?: ReactNode; right?: ReactNode }) {
  const t = useT();
  const router = useRouter();
  const back = () => (window.history.length > 1 ? router.back() : router.push(routes.home()));
  return (
    <header data-block="screen-header" className="grid min-h-14 grid-cols-[1fr_minmax(0,auto)_1fr] items-center gap-2 px-[var(--screen-pad)] pt-2">
      <div className="flex">
        <IconButton icon={<BackIcon />} label={t("place.back")} onClick={back} className="-ml-2.5" />
      </div>
      <div className="min-w-0 text-center">
        {title && <h1 className="truncate text-[18px] font-bold leading-tight">{title}</h1>}
        {subtitle && <p className="line-clamp-2 text-[14px] leading-snug text-ink-2">{subtitle}</p>}
      </div>
      <div className="flex justify-end">{right}</div>
    </header>
  );
}
