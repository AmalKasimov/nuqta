"use client";
import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cn";
import { Skeleton } from "./Skeleton";

export interface CardProps extends HTMLAttributes<HTMLElement> {
  variant?: "default" | "flush" | "sunken";
  loading?: boolean;
  /** Что показать вместо содержимого, пока loading; по умолчанию три строки скелетона. */
  skeleton?: ReactNode;
  as?: "section" | "article" | "div";
}

const SURFACE: Record<NonNullable<CardProps["variant"]>, string> = {
  default: "bg-surface rounded-card p-5",
  flush: "bg-surface rounded-card",
  sunken: "bg-sunken rounded-row p-4",
};

/** Плоская карточка: без рамки и тени. Появление анимирует родитель. */
export function Card({ as = "section", variant = "default", loading = false, skeleton, className, children, ...props }: CardProps) {
  const Element = as;
  const body = loading ? (skeleton ?? <Skeleton lines={3} />) : children;
  return (
    <Element {...props} aria-busy={loading ? true : undefined} className={cx(SURFACE[variant], className)}>
      {body}
    </Element>
  );
}
