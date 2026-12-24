import type { Lang } from "@nuqta/contracts";

export type AgeBand = "15-24" | "25-44" | "45-64" | "65+";
export const HOURS = 17; // 07:00..23:00, индекс 0 = 07:00

/** Замер без текстов: язык подставляет renderMeasurement. Все числа — агрегаты (docs/07 §B3), без кадров и треков. */
export type MeasurementData = {
  measurementId: string;
  placeTitle: string;
  placeId?: string;
  days: number;
  from: string; // YYYY-MM-DD
  to: string;
  status: "scheduled" | "running" | "done" | "offline";
  demo: boolean;
  asOf: string;
  calibration: { manualCount: number; cameraCount: number } | null;
  /** Средние люди/час по типу дня; null — часы без данных или дней такого типа не было. */
  hourly: { weekday: (number | null)[]; weekend: (number | null)[] };
  foodClusterPct: number | null;
  carsPerDay: number | null;
  cars: { model: string; share: number }[];
  incomeIndex: number | null;
  audience: { ageBand: AgeBand; share: number }[];
  womenShare: number | null;
  cameraOkPct: number;
  /** Есть, только если окна прислала камера: конец последнего окна (UTC) и сколько их. */
  camera?: { lastWindowAt: string; windows: number };
  /** Камера, за которой закреплён замер; наружу не отдаётся. */
  cameraId?: string;
};

export type { Lang };
