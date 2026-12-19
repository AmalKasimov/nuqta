import type { Metadata } from "next";
import { DesignSystem } from "./DesignSystem";

export const metadata: Metadata = { title: "Nuqta · design system", robots: { index: false } };

// Доступна как /ds и /_ds (rewrite в next.config.ts).
export default function Page() {
  return <DesignSystem />;
}
