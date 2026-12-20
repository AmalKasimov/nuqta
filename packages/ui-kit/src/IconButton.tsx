"use client";
import type { ReactNode } from "react";
import { motion } from "motion/react";
import { buttonVariant, type ButtonVariant } from "./Button";
import { cx } from "./cn";
import { press } from "./motion";
import type { MotionButtonBase } from "./pressable";

export interface IconButtonProps extends Omit<MotionButtonBase, "children"> {
  icon: ReactNode;
  /** Подпись для экранного диктора (aria-label). */
  label: string;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
}

const BOX = { sm: "size-9", md: "size-11", lg: "size-14" } as const;

/** Круглая кнопка с одной иконкой. */
export function IconButton({ icon, label, size = "md", variant = "ghost", type = "button", className, ...native }: IconButtonProps) {
  return (
    <motion.button
      {...press}
      {...native}
      type={type}
      aria-label={label}
      className={cx("inline-flex shrink-0 select-none items-center justify-center rounded-pill disabled:cursor-not-allowed", BOX[size], buttonVariant[variant], className)}
    >
      {icon}
    </motion.button>
  );
}
