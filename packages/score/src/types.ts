import type { ComponentKey, Format, SourceRef } from "@nuqta/contracts";

export const COMPONENT_KEYS: readonly ComponentKey[] = ["resident", "daytime", "pyatak", "wealth", "momentum", "competition"];

/** Компонента ячейки: процентиль по городу + сырое значение + источник (для UI). */
export type ComponentValue = { percentile: number; raw: number | null; rawUnit: string; source: SourceRef };

export type Cell = {
  id: string;
  district: string;
  lat: number;
  lon: number;
  /** Компоненты на формат: «competition» зависит от формата, поэтому ключ — формат. */
  components: Record<Format, Record<ComponentKey, ComponentValue>>;
  /** Медианная аренда $/мес рядом (OLX, A17), если известна. */
  rentUsd?: number | null;
};

export type FormatWeights = {
  weights: Record<ComponentKey, number>;
  /** true — вклад конкуренции = 100 − процентиль (меньше конкурентов лучше). false — процентиль как есть (унаследовано от контроля docs/08 §3). */
  invertCompetition: boolean;
};

export type ComponentReport = {
  key: ComponentKey;
  percentile: number;
  weight: number;
  contribution: number;
  raw: number | null;
  rawUnit: string;
  source: SourceRef;
};

export type ScoredCell = {
  cellId: string;
  district: string;
  lat: number;
  lon: number;
  format: Format;
  score: number;
  scoreExact: number;
  components: ComponentReport[];
};

export type ShortlistQuery = {
  format: Format;
  districts?: string[];
  rentMaxUsd?: number;
  near?: { lat: number; lon: number; radiusM: number };
  limit?: number;
  /** Ячейки, которые обязаны попасть в выдачу (якорь демо — EVOS), вытесняют самые слабые. */
  pinned?: string[];
};

export type ShortlistEntry = ScoredCell & {
  rank: number;
  /** Вход для «reason»: чем этот адрес отличается от соседей по списку. */
  reasonInputs: {
    topComponents: ComponentKey[];
    weakestComponent: ComponentKey;
    tiedWith?: string;
    tieBrokenBy?: "daytime";
    pinned?: boolean;
    rentKnown: boolean;
  };
};
