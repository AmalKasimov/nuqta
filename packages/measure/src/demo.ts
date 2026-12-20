// Демо-замеры (синтетика, demo: true). EVOS — цифры сюжета демо (docs/08 §3: сумма будней 9 840); Катортол — генератор.
import { syntheticMeasurement } from "./synthetic";
import type { MeasurementData } from "./types";

export const EVOS_DEMO: MeasurementData = {
  measurementId: "ms-demo-evos-7d",
  placeTitle: "EVOS Chilanzar",
  placeId: "evos-chilanzar",
  days: 7,
  from: "2026-12-08",
  to: "2026-12-14",
  status: "done",
  demo: true,
  asOf: "2026-12-14",
  calibration: { manualCount: 212, cameraCount: 205 },
  hourly: { weekday: [218, 445, 514, 475, 485, 574, 633, 583, 554, 603, 732, 949, 880, 801, 613, 455, 326], weekend: [85, 163, 241, 326, 390, 468, 496, 503, 496, 510, 538, 630, 595, 567, 468, 368, 276] },
  foodClusterPct: 14,
  carsPerDay: 4300,
  cars: [{"model": "Cobalt", "share": 0.24}, {"model": "Spark", "share": 0.21}, {"model": "Nexia 3", "share": 0.14}, {"model": "Gentra", "share": 0.11}, {"model": "Damas", "share": 0.08}, {"model": "Matiz", "share": 0.08}, {"model": "Malibu", "share": 0.05}, {"model": "Tracker", "share": 0.04}, {"model": "other", "share": 0.05}],
  incomeIndex: 0.92,
  audience: [{ ageBand: "15-24", share: 0.26 }, { ageBand: "25-44", share: 0.44 }, { ageBand: "45-64", share: 0.22 }, { ageBand: "65+", share: 0.08 }],
  womenShare: 0.48,
  cameraOkPct: 98,
};

export const KATORTOL_DEMO: MeasurementData = {
  ...syntheticMeasurement({ measurementId: "ms-demo-katortol-7d", placeTitle: "Катортол, 12", days: 7, from: "2026-12-08", asOf: "2026-12-14" }),
  placeId: "katortol-12",
};

export const DEMO_MEASUREMENTS: readonly MeasurementData[] = [EVOS_DEMO, KATORTOL_DEMO];
