"use client";
import { Button, useT } from "@nuqta/ui-kit";
import Link from "next/link";
import { routes } from "@/lib/app/routes";

/** Честное состояние ошибки/пусто: текст и «Повторить» (или «На главную» для «не найдено»). */
export function ScreenError({ kind, message, onRetry, className }: { kind: "offline" | "not_found" | "error"; message?: string; onRetry?: () => void; className?: string }) {
  const t = useT();
  const text = kind === "offline" ? t("place.state.offline") : kind === "not_found" ? t("place.state.notFound") : (message ?? t("place.state.error"));
  return (
    <div role="alert" className={`flex flex-col items-center gap-4 py-10 text-center ${className ?? ""}`}>
      <p className="max-w-[320px] text-[16px] text-ink-2">{text}</p>
      {kind === "not_found" ? (
        <Link href={routes.home()} className="flex h-11 items-center rounded-pill bg-sunken px-5 text-[16px] font-medium text-ink active:scale-[0.97]">
          {t("place.state.home")}
        </Link>
      ) : (
        onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            {t("place.state.retry")}
          </Button>
        )
      )}
    </div>
  );
}

export function EmptyState({ text, className }: { text: string; className?: string }) {
  const t = useT();
  return (
    <div className={`flex flex-col items-center gap-4 py-10 text-center ${className ?? ""}`}>
      <p className="max-w-[320px] text-[16px] text-ink-2">{text}</p>
      <Link href={routes.home()} className="flex h-11 items-center rounded-pill bg-sunken px-5 text-[16px] font-medium text-ink active:scale-[0.97]">
        {t("place.state.home")}
      </Link>
    </div>
  );
}
