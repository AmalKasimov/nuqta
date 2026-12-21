"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx, useT } from "@nuqta/ui-kit";
import { PersonIcon, SparkIcon } from "@/components/icons";
import { profileInitial, useProfile } from "@/lib/app/profile";
import { routes } from "@/lib/app/routes";
import { Brand } from "./PlatformNav";

/** Экран раздела: на телефоне сверху бренд, помощник и профиль, на десктопе они в сайдбаре. */
export function Page({ title, lead, actions, children, className }: { title: string; lead?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-10 sm:px-6 lg:px-9">
      <MobileTop />
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pb-5 pt-3 lg:pb-6 lg:pt-9">
        <div className="min-w-0">
          <h1 className="text-balance text-[30px] font-medium leading-[1.12] tracking-[-0.02em] lg:text-[38px]">{title}</h1>
          {lead && <p className="mt-1.5 max-w-[60ch] text-[15px] leading-snug text-ink-2 lg:text-[16px]">{lead}</p>}
        </div>
        {actions}
      </header>
      <div className={className}>{children}</div>
    </div>
  );
}

function MobileTop() {
  const t = useT();
  const [profile] = useProfile();
  return (
    <div className="flex h-14 items-center justify-between lg:hidden">
      <Brand />
      <div className="flex items-center gap-2">
        <Link href={routes.chat()} className="flex h-10 items-center gap-1.5 rounded-pill bg-accent-soft px-3.5 text-[14px] font-medium text-accent-ink">
          <SparkIcon width={16} height={16} />
          {t("platform.nav.chatShort")}
        </Link>
        <Link href={routes.profile()} aria-label={t("shell.avatar")} className="flex size-10 items-center justify-center rounded-pill bg-sunken text-[15px] font-medium">
          {profileInitial(profile) ?? <PersonIcon width={20} height={20} />}
        </Link>
      </div>
    </div>
  );
}

export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("nq-panel min-w-0 p-4 lg:p-5", className)}>
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title && <h2 className="text-[18px] font-bold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
