// Ограничения /api/chat (каждый ход может звать Claude).
// Основной лимит — по анонимной сессии из cookie: на хакатоне все сидят за одним NAT, лимит по IP блокировал бы зал.
// По IP — только широкий потолок (от скрипта, который сбрасывает cookie). Плюс дневной бюджет токенов на весь сервис.
// supabase-режим — счётчики в БД (у serverless-инстансов нет общей памяти), fixtures и тесты — в памяти.
import { createHash, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { wallClockMs } from "./clock";
import { DataError, resolveKind } from "./data";
import { createSupabaseClient } from "./data/supabase";

export const CHAT_LIMITS = {
  session: { limit: 20, windowS: 600 },
  ip: { limit: 300, windowS: 600 },
  /** Запросы без cookie с одного IP: у живого человека такой ход один (дальше cookie уже стоит). Скрипт, сбрасывающий cookie, упирается сюда. */
  cookieless: { limit: 60, windowS: 600 },
  /** «Глубокий отчёт» (Sonnet) — свой потолок на сессию; сверх него ход идёт на Haiku. */
  deep: { limit: 5, windowS: 3600 },
} as const;

/** Сколько токенов резервируем в дневном бюджете до хода (снимается после хода): параллельные запросы не проскакивают лимит. */
export const TURN_TOKEN_RESERVE = { normal: 20_000, deep: 60_000 } as const;

/** Запись (REST) и публичные ссылки: основной лимит — по сессии, по IP — широкий потолок (за NAT хакатона сидит зал). */
export const WRITE_LIMITS = {
  shortlists: { session: { limit: 30, windowS: 600 }, ip: { limit: 300, windowS: 600 } },
  passports: { session: { limit: 5, windowS: 600 }, ip: { limit: 60, windowS: 600 } },
  measurements: { session: { limit: 10, windowS: 600 }, ip: { limit: 100, windowS: 600 } },
  photo: { session: { limit: 10, windowS: 600 }, ip: { limit: 60, windowS: 600 } },
  /** /api/p/:token — только IP: перебор токенов. */
  publicPassport: { ip: { limit: 60, windowS: 60 } },
} as const satisfies Record<string, { session?: { limit: number; windowS: number }; ip: { limit: number; windowS: number } }>;
export type WriteBucket = keyof typeof WRITE_LIMITS;
/** Токенов Claude в сутки на весь сервис (вход + выход); env CHAT_DAILY_TOKEN_BUDGET. Дальше — ответы правилами. */
export const DEFAULT_DAILY_TOKEN_BUDGET = 3_000_000;

export const SESSION_COOKIE = "nuqta_sid";
const SESSION_RE = /^[0-9a-f-]{36}$/;

export type RateResult = { allowed: boolean; retryAfterS: number };
export interface RateLimiter {
  hit(key: string, limit: number, windowS: number): Promise<RateResult>;
}
export interface TokenBudget {
  /** true — модели можно звать сегодня. */
  available(): Promise<boolean>;
  /** Прибавить (или вернуть, если отрицательно) токены к сегодняшнему счёту. */
  add(tokens: number): Promise<void>;
  /** Занять токены до хода: сначала прибавляем, потом проверяем. false — бюджета нет, резерв уже возвращён. */
  reserve(tokens: number): Promise<boolean>;
}

/** Анонимная сессия из cookie; нет или подделана — новая (её надо поставить в ответ). */
export function sessionFromCookie(req: Request): { sid: string; isNew: boolean } {
  const m = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(req.headers.get("cookie") ?? "");
  const v = m?.[1] ? decodeURIComponent(m[1]) : "";
  return SESSION_RE.test(v) ? { sid: v, isNew: false } : { sid: randomUUID(), isNew: true };
}

export function sessionCookie(sid: string): string {
  return `${SESSION_COOKIE}=${sid}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`;
}

/** IP клиента: первый адрес в x-forwarded-for (Vercel ставит его сам), иначе x-real-ip. Хранится только хэш. */
export function clientIpKey(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
  return `ip:${createHash("sha256").update(`nuqta-chat:${ip}`).digest("hex").slice(0, 32)}`;
}

export function createMemoryLimiter(nowMs: () => number): RateLimiter {
  const hits = new Map<string, number[]>();
  return {
    async hit(key, limit, windowS) {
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

export function createSupabaseLimiter(db: SupabaseClient): RateLimiter {
  return {
    async hit(key, limit, windowS) {
      const { data, error } = await db.rpc("rate_hit", { p_key: key, p_window_s: windowS, p_limit: limit });
      if (error) throw new Error(`supabase: ${error.message}`);
      const row = (data as { allowed: boolean; retry_after_s: number }[])[0]!;
      return { allowed: row.allowed, retryAfterS: row.retry_after_s };
    },
  };
}

/** Бюджет на сутки (UTC) в памяти процесса. */
export function createMemoryBudget(limit: number, nowMs: () => number): TokenBudget {
  let day = "";
  let used = 0;
  const roll = () => {
    const d = new Date(nowMs()).toISOString().slice(0, 10);
    if (d !== day) [day, used] = [d, 0];
  };
  return {
    async available() {
      roll();
      return used < limit;
    },
    async add(tokens) {
      roll();
      used += tokens;
    },
    async reserve(tokens) {
      roll();
      used += tokens;
      if (used <= limit) return true;
      used -= tokens;
      return false;
    },
  };
}

export function createSupabaseBudget(db: SupabaseClient, limit: number): TokenBudget {
  return {
    async available() {
      const { data, error } = await db.rpc("tokens_today");
      if (error) throw new Error(`supabase: ${error.message}`);
      return Number(data ?? 0) < limit;
    },
    async add(tokens) {
      if (tokens === 0) return;
      const { error } = await db.rpc("tokens_add", { p_tokens: Math.round(tokens) });
      if (error) throw new Error(`supabase: ${error.message}`);
    },
    // Прибавить, затем прочитать итог: параллельные ходы видят резервы друг друга (окно гонки — два RPC, а не весь ход).
    async reserve(tokens) {
      await this.add(tokens);
      const { data, error } = await db.rpc("tokens_today");
      if (error) throw new Error(`supabase: ${error.message}`);
      if (Number(data ?? 0) <= limit) return true;
      await this.add(-tokens);
      return false;
    },
  };
}

const g = globalThis as { __nuqtaLimiter?: RateLimiter };
/** Один лимитер на процесс для чата, фото и записи: supabase-режим — в БД, иначе в памяти. */
export function sharedLimiter(): RateLimiter {
  return (g.__nuqtaLimiter ??= resolveKind() === "supabase" ? createSupabaseLimiter(createSupabaseClient()) : createMemoryLimiter(wallClockMs));
}

/** Лимит недоступен (БД) — пропускаем: работа важнее, но пишем в лог. */
export async function hitOpen(limiter: RateLimiter, key: string, limit: number, windowS: number): Promise<RateResult> {
  try {
    return await limiter.hit(key, limit, windowS);
  } catch (e) {
    console.error("rate limit unavailable", e);
    return { allowed: true, retryAfterS: 0 };
  }
}

/** Лимит записи: по сессии (если есть) и потолок по IP. Превышен — DataError rate_limited (429 с Retry-After). */
export async function enforceLimit(req: Request, bucket: WriteBucket, sessionId: string | null, limiter: RateLimiter = sharedLimiter()): Promise<void> {
  const l: { session?: { limit: number; windowS: number }; ip: { limit: number; windowS: number } } = WRITE_LIMITS[bucket];
  const checks = [hitOpen(limiter, `${bucket}:${clientIpKey(req)}`, l.ip.limit, l.ip.windowS)];
  if (l.session && sessionId) checks.push(hitOpen(limiter, `${bucket}:sid:${sessionId}`, l.session.limit, l.session.windowS));
  const blocked = (await Promise.all(checks)).find((r) => !r.allowed);
  if (blocked) throw new DataError("rate_limited", `${bucket} rate limited`, { retryAfterS: blocked.retryAfterS });
}
