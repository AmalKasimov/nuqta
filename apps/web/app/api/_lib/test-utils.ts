// Route test helpers: load a route module under DATA_SOURCE=fixtures|supabase. Supabase mode runs only when NEXT_PUBLIC_SUPABASE_URL is set.
import { vi } from "vitest";

export type Mode = "fixtures" | "supabase";
export const modes: Mode[] = process.env.NEXT_PUBLIC_SUPABASE_URL ? ["fixtures", "supabase"] : ["fixtures"];
/** Карта в supabase-режиме требует PostGIS; локальный стенд scripts/local-supabase без него (NUQTA_NO_POSTGIS=1). */
export const mapModes: Mode[] = modes.filter((m) => m === "fixtures" || !process.env.NUQTA_NO_POSTGIS);
export const SESSION = "route-test-session";

/** Fresh module graph per mode, so getData() caches a source of that kind. */
export async function loadRoute<T>(mode: Mode, importer: () => Promise<T>): Promise<T> {
  process.env.DATA_SOURCE = mode;
  vi.resetModules();
  return importer();
}

export const get = (path: string, headers: Record<string, string> = {}) => new Request(`http://localhost${path}`, { headers });
export const post = (path: string, body: unknown, headers: Record<string, string> = { "x-session-id": SESSION }) =>
  new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
export const ctx = <P extends Record<string, string>>(params: P) => ({ params: Promise.resolve(params) });
