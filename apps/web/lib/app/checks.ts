// «Мой адрес»: проверенные адреса для «Моих мест» (S7). Главный чат в режиме адреса отдаёт карточку места без треда,
// поэтому факт проверки храним на устройстве (как профиль и сессию): placeId, формат, подпись адреса и время.
// Оценку здесь не храним — сайдбар считает её заново (GET /api/places/:id?format=).
import { Format } from "@nuqta/contracts";

export const CHECKS_KEY = "nq_checks";
const MAX = 30;

export type AddressCheck = { placeId: string; format?: Format; title: string; at: string };

function parse(raw: string | null): AddressCheck[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v.flatMap((x) => {
      const o = x as Partial<AddressCheck>;
      if (typeof o.placeId !== "string" || !o.placeId || typeof o.title !== "string" || typeof o.at !== "string") return [];
      const f = Format.safeParse(o.format).data;
      return [{ placeId: o.placeId, title: o.title, at: o.at, ...(f ? { format: f } : {}) }];
    });
  } catch {
    return [];
  }
}

/** Новая проверка встаёт первой; тот же адрес под тем же форматом не дублируется. */
export function addCheck(list: AddressCheck[], c: AddressCheck): AddressCheck[] {
  return [c, ...list.filter((x) => !(x.placeId === c.placeId && x.format === c.format))].slice(0, MAX);
}

export function loadChecks(): AddressCheck[] {
  if (typeof window === "undefined") return [];
  try {
    return parse(window.localStorage.getItem(CHECKS_KEY));
  } catch {
    return [];
  }
}

export function saveCheck(c: AddressCheck): void {
  try {
    window.localStorage.setItem(CHECKS_KEY, JSON.stringify(addCheck(loadChecks(), c)));
  } catch {
    /* приватный режим: без списка */
  }
}
