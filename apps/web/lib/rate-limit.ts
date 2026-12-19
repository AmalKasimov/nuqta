// Ограничение частоты /api/chat: каждый ход может звать Claude, поэтому запросы с одного IP считаются в окне.
// supabase-режим — счётчик в таблице rate_hits (у serverless-инстансов нет общей памяти), fixtures и тесты — в памяти.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export const CHAT_RATE = { limit: 20, windowS: 600 } as const;

export type RateResult = { allowed: boolean; retryAfterS: number };
export interface RateLimiter {
  hit(key: string): Promise<RateResult>;
}

/** IP клиента: первый адрес в x-forwarded-for (Vercel ставит его сам), иначе x-real-ip. Хранится только хэш. */
export function clientKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`nuqta-chat:${ip}`).digest("hex").slice(0, 32);
}

export function createMemoryLimiter(limit: number, windowS: number, nowMs: () => number): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    async hit(key) {
      const now = nowMs();
      const fresh = (hits.get(key) ?? []).filter((t) => t > now - windowS * 1000);
      if (fresh.length >= limit) {
        hits.set(key, fresh);
        return { allowed: false, retryAfterS: Math.max(1, Math.ceil((fresh[0]! + windowS * 1000 - now) / 1000)) };
      }
      fresh.push(now);
      hits.set(key, fresh);
      return { allowed: true, retryAfterS: 0 };
    },
  };
}

export function createSupabaseLimiter(db: SupabaseClient, limit: number, windowS: number): RateLimiter {
  return {
    async hit(key) {
      const { data, error } = await db.rpc("rate_hit", { p_key: key, p_window_s: windowS, p_limit: limit });
      if (error) throw new Error(`supabase: ${error.message}`);
      const row = (data as { allowed: boolean; retry_after_s: number }[])[0]!;
      return { allowed: row.allowed, retryAfterS: row.retry_after_s };
    },
  };
}
