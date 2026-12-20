"use client";
import { createContext, Fragment, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ToastProvider } from "@nuqta/ui-kit";
import { Drawer } from "@/components/shell";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { ApiProvider } from "@/lib/app/ApiProvider";
import { installHistoryDepth } from "@/lib/app/back";

type Shell = { openMenu: () => void; closeMenu: () => void; /** Пересоздать текущий экран (новая проверка на той же странице). */ restart: () => void };
const ShellCtx = createContext<Shell>({ openMenu: () => {}, closeMenu: () => {}, restart: () => {} });
/** Экраны открывают сайдбар кнопкой меню в своей шапке. */
export const useShell = () => useContext(ShellCtx);

export function AppShell({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState(false);
  const [generation, setGeneration] = useState(0);
  // Глубина внутренней истории для «назад» (lib/app/back.ts): ставим до первой клиентской навигации.
  useEffect(() => installHistoryDepth(), []);
  const shell = useMemo(() => ({ openMenu: () => setMenu(true), closeMenu: () => setMenu(false), restart: () => setGeneration((g) => g + 1) }), []);
  return (
    <ApiProvider>
      <ToastProvider>
        <ShellCtx.Provider value={shell}>
          <Fragment key={generation}>{children}</Fragment>
          <Drawer open={menu} onClose={shell.closeMenu} fill>
            <Sidebar onNavigate={shell.closeMenu} />
          </Drawer>
        </ShellCtx.Provider>
      </ToastProvider>
    </ApiProvider>
  );
}
