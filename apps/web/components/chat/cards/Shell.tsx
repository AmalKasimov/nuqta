import type { ReactNode } from "react";
import { cx } from "@nuqta/ui-kit";

/** Подложка карточки ленты: белая, радиус 28, мягкая тень (цвет из токена). */
export function CardShell({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section
      aria-label={label}
      className={cx("rounded-card bg-surface p-5 shadow-[0_10px_30px_-14px_var(--color-bar)]", className)}
    >
      {children}
    </section>
  );
}
