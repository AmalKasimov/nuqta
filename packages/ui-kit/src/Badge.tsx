import type { ReactNode } from "react";
import { cx } from "./cn";

export type BadgeVariant = "soft" | "neutral" | "success" | "dark";

const TONE = {
  soft: "bg-accent-soft text-accent-ink",
  neutral: "bg-sunken text-ink-2",
  success: "bg-success-soft text-success-ink",
  dark: "bg-ink text-bg",
} satisfies Record<BadgeVariant, string>;

/** Короткая метка-пилюля: «демо», «Измерено камерой». */
export function Badge({ children, className, variant = "soft" }: { children: ReactNode; className?: string; variant?: BadgeVariant }) {
  const base = "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-pill px-2.5 text-[13px] font-medium";
  return <span className={cx(base, TONE[variant], className)}>{children}</span>;
}
