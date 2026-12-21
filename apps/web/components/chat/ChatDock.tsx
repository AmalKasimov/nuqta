"use client";
import type { ReactNode } from "react";
import { useKeyboardInset } from "@/components/shell/useKeyboardInset";

/** Низ экрана: подсказки/чипсы над полем и само поле; липнет к клавиатуре transform'ом (без ре-рендера). */
export function ChatDock({ above, children, fade = true }: { above?: ReactNode; children: ReactNode; fade?: boolean }) {
  const ref = useKeyboardInset<HTMLDivElement>();
  return (
    <div ref={ref} data-chat-dock="" className="pointer-events-none fixed left-[var(--nav-w)] right-0 bottom-0 z-20 will-change-transform">
      <div className={`pointer-events-auto mx-auto flex w-full max-w-[560px] flex-col gap-3 ${fade ? "bg-linear-to-b from-bg/0 via-bg/80 to-bg/60" : ""} px-[var(--screen-pad)] pt-4 pb-[max(16px,env(safe-area-inset-bottom))]`}>
        {above}
        {children}
      </div>
    </div>
  );
}
