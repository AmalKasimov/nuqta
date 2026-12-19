// Зона be-db: адаптер DATA_SOURCE=supabase по docs/07 §C. Формы — как у fixtures.ts.
import { DataError } from "./errors";
import type { DataSource } from "./types";

export function createSupabaseSource(): DataSource {
  throw new DataError("not_configured", "supabase adapter is not implemented yet (be-db)");
}
