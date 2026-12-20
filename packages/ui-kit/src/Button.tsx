"use client";
import type { MouseEventHandler, ReactNode } from "react";
import { motion } from "motion/react";
import { cx } from "./cn";
import { press } from "./motion";
import type { MotionButtonBase } from "./pressable";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "dark" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends MotionButtonBase {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Показывает спиннер и глотает клики, но кнопка остаётся в фокусе и в табуляции. */
  loading?: boolean;
  fullWidth?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
}

/** Цвета вариантов. Экспортируются: IconButton красится так же. */
export const buttonVariant: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-press disabled:bg-sunken disabled:text-ink-3",
  dark: "bg-ink text-bg hover:bg-ink-hover disabled:bg-sunken disabled:text-ink-3",
  secondary: "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-sunken disabled:text-ink-3",
  ghost: "text-ink-2 hover:bg-sunken hover:text-ink disabled:text-ink-3",
  danger: "text-danger hover:bg-danger-soft disabled:text-ink-3",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-9 gap-1.5 rounded-pill px-4 text-[14px]",
  md: "h-11 gap-2 rounded-pill px-5 text-[16px]",
  lg: "h-13 gap-2 rounded-pill px-6 text-[16px] font-medium", // 52 px
};

const BASE = "relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap font-medium disabled:cursor-not-allowed";

export function Button(props: ButtonProps) {
  const { variant = "primary", size = "md", loading = false, fullWidth = false, iconLeft, iconRight, type = "button", className, children, onClick, ...native } = props;

  const handleClick: MouseEventHandler<HTMLButtonElement> = (event) => {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <motion.button
      {...press}
      {...native}
      type={type}
      onClick={handleClick}
      aria-busy={loading ? true : undefined}
      aria-disabled={loading ? true : undefined}
      className={cx(BASE, SIZE[size], buttonVariant[variant], fullWidth && "w-full", className)}
    >
      {iconLeft}
      <span className={loading ? "opacity-0" : undefined}>{children}</span>
      {iconRight}
      {loading ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner />
        </span>
      ) : null}
    </motion.button>
  );
}
