"use client";
import { useT } from "@nuqta/ui-kit";

// Каркас S7; верстает fe-c: список мест (GET /api/chat/threads + /api/places + /api/measurements), «Новая проверка», «Сдаю помещение», RU · UZ.
export function Sidebar({ onNavigate: _onNavigate }: { onNavigate: () => void }) {
  const t = useT();
  return <p className="text-ink-2">{t("drawer.empty")}</p>;
}
