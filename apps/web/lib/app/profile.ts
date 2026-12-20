"use client";
// Профиль пользователя (без авторизации): имя, занятие, какой бизнес хочет открыть, район. Живёт в localStorage этого устройства.
import { useCallback, useSyncExternalStore } from "react";
import { Format } from "@nuqta/contracts";
import { z } from "zod";

export const PROFILE_KEY = "nq_profile";
const EVENT = "nq:profile";

/** Формат как в слотах интервью: четыре скоринговых + «другое». */
export const ProfileFormat = z.union([Format, z.literal("other")]);
export type ProfileFormat = z.infer<typeof ProfileFormat>;
export const PROFILE_FORMATS: readonly ProfileFormat[] = [...Format.options, "other"];

/** Канонические районы Ташкента (как в API); подписи — chat.district.*. */
export const DISTRICTS = [
  "Bektemir",
  "Chilonzor",
  "Mirobod",
  "Mirzo Ulugbek",
  "Olmazor",
  "Sergeli",
  "Shayhontohur",
  "Uchtepa",
  "Yakkasaroy",
  "Yashnobod",
  "Yangihayot",
  "Yunusobod",
] as const;

const Profile = z.object({
  name: z.string().max(60).optional().catch(undefined),
  occupation: z.string().max(80).optional().catch(undefined),
  format: ProfileFormat.optional().catch(undefined),
  district: z.enum(DISTRICTS).optional().catch(undefined),
});
export type Profile = z.infer<typeof Profile>;

const EMPTY: Profile = {};
let cache: { raw: string | null; value: Profile } = { raw: null, value: EMPTY };

export function loadProfile(): Profile {
  if (typeof window === "undefined") return EMPTY;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(PROFILE_KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try {
    value = raw ? Profile.catch(EMPTY).parse(JSON.parse(raw)) : EMPTY;
  } catch {
    /* битый JSON — пустой профиль */
  }
  cache = { raw, value };
  return value;
}

/** Слияние с текущим профилем; пустые строки убираются. */
export function saveProfile(patch: Partial<Profile>) {
  const next: Record<string, unknown> = { ...loadProfile(), ...patch };
  for (const k of Object.keys(next)) if (next[k] === undefined || next[k] === "") delete next[k];
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
  } catch {
    /* приватный режим: профиль только на эту вкладку не сохраняем */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Первая буква имени для аватара (или null). */
export function profileInitial(p: Profile): string | null {
  const ch = p.name?.trim().charAt(0);
  return ch ? ch.toLocaleUpperCase() : null;
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === PROFILE_KEY && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

/** Профиль + сеттер; на сервере — пустой (гидрация без расхождений). */
export function useProfile(): [Profile, (patch: Partial<Profile>) => void] {
  const profile = useSyncExternalStore(subscribe, loadProfile, () => EMPTY);
  const update = useCallback((patch: Partial<Profile>) => saveProfile(patch), []);
  return [profile, update];
}
