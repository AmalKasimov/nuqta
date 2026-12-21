"use client";
import { useEffect, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ToastProvider } from "@nuqta/ui-kit";
import { showTabs } from "@/components/platform/nav";
import { SideNav, TabBar } from "@/components/platform/PlatformNav";
import { ApiProvider } from "@/lib/app/ApiProvider";
import { installHistoryDepth } from "@/lib/app/back";

/** Каркас платформы: сайдбар на десктопе, вкладки внизу на телефоне. Отступы экранам дают --nav-w и --tab-h (globals.css). */
export function AppShell({ children }: { children: ReactNode }) {
  const tabs = showTabs(usePathname());
  // Глубина внутренней истории для «назад» (lib/app/back.ts): ставим до первой клиентской навигации.
  useEffect(() => installHistoryDepth(), []);
  return (
    <ApiProvider>
      <ToastProvider>
        <div className="nq-shell" data-tabs={tabs}>
          <SideNav />
          <div className="pb-[var(--tab-h)] pl-[var(--nav-w)]">{children}</div>
          {tabs && <TabBar />}
        </div>
      </ToastProvider>
    </ApiProvider>
  );
}
