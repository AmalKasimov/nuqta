"use client";
// Статус камеры в строке места: текст и цвет точки по статусу замера.
import { useCallback } from "react";
import { useT } from "@nuqta/ui-kit";
import { measurementDay } from "@/components/measure/stats";
import { useShortDate } from "@/components/measure/useMeasurement";
import type { PlaceRow } from "./rows";

const DOT: Record<string, string> = { running: "bg-success", done: "bg-success", scheduled: "bg-ink-3", offline: "bg-danger" };

export function useMeasurementLabel() {
  const t = useT();
  const date = useShortDate();
  return useCallback(
    (m: NonNullable<PlaceRow["measurement"]>) => {
      const dot = DOT[m.status] ?? "bg-ink-3";
      if (m.status === "running" && m.from && m.days) return { dot, text: t("measure.sidebar.camera.running", { day: measurementDay(m.from, m.days), days: m.days }) };
      if (m.status === "scheduled" && m.from) return { dot, text: t("measure.sidebar.camera.scheduled", { date: date(m.from) }) };
      if (m.status === "done" || m.status === "offline") return { dot, text: t(`measure.sidebar.camera.${m.status}`) };
      return { dot, text: t("measure.sidebar.camera.done") };
    },
    [t, date],
  );
}
