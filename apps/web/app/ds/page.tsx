import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DesignSystem } from "./DesignSystem";

export const metadata: Metadata = { title: "Nuqta · design system", robots: { index: false } };

// Доступна как /ds и /_ds (rewrite в next.config.ts) — только в dev; в production-сборке 404 (аудит).
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DesignSystem />;
}
