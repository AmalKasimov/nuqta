import type { ComponentKey, Format, SourceRef } from "@nuqta/contracts";

export const COMPONENT_KEYS: readonly ComponentKey[] = ["resident", "daytime", "pyatak", "wealth", "momentum", "competition"];

/** Компонента ячейки: процентиль по городу + сырое значение + источник (для UI). */
export type ComponentValue = {
  percentile: number; raw: number | null; rawUnit: string; source: SourceRef; kind?: AgglomerationKind;
  /** Только у competition (QA 20.12, п. 2): false — точек Overture вокруг слишком мало, чтобы «конкурентов нет» что-то значило; компонента нейтральна. */
  known?: boolean;
  /** Только у competition: сколько точек любых категорий в 500 м нужно, чтобы ждать ≥ 1 точку формата (1 / доля формата в Overture). */
  minCoverage?: number;
};

/** PATCH-01: cluster — соседи того же формата помогают до насыщения; rival — конкурент рядом делит спрос. */
export type AgglomerationKind = "cluster" | "rival";
/** radiusM — полный вес; дальше вес линейно падает до 0 на ringM (соседние квадраты сетки считаются, но слабее). */
export type Agglomeration =
  | { kind: "cluster"; radiusM: number; ringM: number; nSat: number; cats: readonly string[]; unit: string }
  | { kind: "rival"; radiusM: number; ringM: number; cats: readonly string[]; unit: string };

/** Якоря спроса формата: места, которые приводят клиентов (офисы и вузы — кофейне, больницы — аптеке). cats: категория Overture → вес. */
export type Anchors = { radiusM: number; ringM: number; cats: Readonly<Record<string, number>>; unit: string };

export type Cell = {
  id: string;
  district: string;
  lat: number;
  lon: number;
  /** Компоненты на формат: «competition» зависит от формата, поэтому ключ — формат. */
  components: Record<Format, Record<ComponentKey, ComponentValue>>;
  /** Точек Overture любых категорий в 500 м от центра (покрытие данными, QA 20.12, п. 2). */
  poiCount500?: number;
  /** Данных нет совсем: жители неизвестны и в 500 м ни одной точки (Yangi Toshkent, QA 20.12, п. 5) — в шорт-лист не берём. */
  noData?: boolean;
  /** Медиана ставки аренды $/м²/мес в 1 км (OLX, очищенная, @nuqta/places rent.ts), если объявлений рядом хватает. */
  rentUsdM2?: number | null;
  /** true — объявлений в 1 км мало, rentUsdM2 = медиана района (n ≥ 15), «оценка по району» (QA 20.12, п. 4). */
  rentEstimated?: boolean;
};

export type FormatWeights = {
  /** competition — компонента «конкуренты/кластер» 0–100 по таблице FORMAT_AGGLOMERATION (уже с нужным знаком). */
  weights: Record<ComponentKey, number>;
};

export type ComponentReport = {
  key: ComponentKey;
  percentile: number;
  weight: number;
  contribution: number;
  raw: number | null;
  rawUnit: string;
  source: SourceRef;
  /** только у competition: cluster | rival (PATCH-01) */
  kind?: AgglomerationKind;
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
  /** Площадь для бюджета аренды, м²: ставка $/м² × площадь ≤ rentMaxUsd. Нет — FORMAT_DEFAULT_AREA_M2[format]. */
  areaM2?: number;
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
    /** exact — точный скор чуть ниже; daytime — точные равны, порядок по дневному потоку. */
    tieBrokenBy?: "exact" | "daytime";
    pinned?: boolean;
    rentKnown: boolean;
    /** Ставка — оценка по медиане района, а не объявления в 1 км. */
    rentEstimated?: boolean;
  };
};
