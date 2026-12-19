// Выбор источника данных. Меняет только оркестратор.
import { createFixturesSource } from "./fixtures";
import { createSupabaseSource } from "./supabase";
import type { DataSource } from "./types";

export type { DataSource } from "./types";
export { DataError } from "./errors";

export type DataSourceKind = DataSource["kind"];

export function resolveKind(env: Record<string, string | undefined> = process.env): DataSourceKind {
  const v = env.DATA_SOURCE ?? "fixtures";
  if (v !== "fixtures" && v !== "supabase") throw new Error(`DATA_SOURCE must be fixtures|supabase, got ${v}`);
  return v;
}

export function createDataSource(kind: DataSourceKind): DataSource {
  return kind === "supabase" ? createSupabaseSource() : createFixturesSource();
}

let cached: DataSource | undefined;
/** Источник на процесс (fixtures держит сессии в памяти). */
export function getData(): DataSource {
  cached ??= createDataSource(resolveKind());
  return cached;
}
