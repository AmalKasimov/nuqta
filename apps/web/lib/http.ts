// Общие ответы роутов: ошибки в форме ApiError docs/08.
// Код — snake_case, текст — из словаря ниже на языке запроса. Сырые тексты zod, Supabase и исключений наружу не уходят (аудит 20.12, п. 7).
import type { Lang } from "@nuqta/contracts";
import { ZodError } from "zod";
import { DataError, type DataErrorCode } from "./data/errors";

export type ApiErrorCode = DataErrorCode | "internal";

const STATUS: Record<ApiErrorCode, number> = {
  not_found: 404, bad_request: 400, bad_date: 400, min_days: 400, rate_limited: 429, not_configured: 503, internal: 500,
};

type Vars = { min?: number; days?: number };
const MESSAGES: Record<Lang, Record<ApiErrorCode, (v: Vars) => string>> = {
  ru: {
    bad_request: () => "Не получилось разобрать запрос. Проверьте данные и попробуйте ещё раз.",
    bad_date: () => "Такой даты нет или она уже прошла. Выберите дату начала с сегодняшнего дня.",
    min_days: (v) => `Минимальный замер — ${v.days ?? 3} дня: монтаж и демонтаж камеры стоят денег.`,
    not_found: () => "Не нашли. Возможно, ссылка устарела.",
    rate_limited: (v) => `Слишком много запросов подряд. Попробуйте через ${v.min ?? 1} мин.`,
    not_configured: () => "Сервис временно недоступен.",
    internal: () => "Что-то пошло не так. Попробуйте ещё раз.",
  },
  uz: {
    bad_request: () => "So'rovni tushunib bo'lmadi. Ma'lumotlarni tekshirib, qayta urinib ko'ring.",
    bad_date: () => "Bunday sana yo'q yoki u o'tib ketgan. Bugundan boshlab sana tanlang.",
    min_days: (v) => `Eng kam o'lchov — ${v.days ?? 3} kun: kamerani o'rnatish va yechish pul turadi.`,
    not_found: () => "Topilmadi. Havola eskirgan bo'lishi mumkin.",
    rate_limited: (v) => `Juda ko'p so'rov. ${v.min ?? 1} daqiqadan keyin urinib ko'ring.`,
    not_configured: () => "Xizmat vaqtincha ishlamayapti.",
    internal: () => "Nimadir xato ketdi. Qayta urinib ko'ring.",
  },
};

export function apiMessage(code: ApiErrorCode, lang: Lang = "ru", vars: Vars = {}): string {
  return MESSAGES[lang][code](vars);
}

export function apiError(code: ApiErrorCode, lang: Lang = "ru", vars: Vars = {}, headers: Record<string, string> = {}): Response {
  return Response.json({ error: { code, message: apiMessage(code, lang, vars) } }, { status: STATUS[code], headers });
}

/** Язык ответа об ошибке: `lang` из тела или `?lang=`; не разобрали — ru. Никогда не бросает. */
export function langOf(req?: Request | null, body?: unknown): Lang {
  const fromBody = body && typeof body === "object" ? (body as { lang?: unknown }).lang : undefined;
  if (fromBody === "uz" || fromBody === "ru") return fromBody;
  try {
    return req && new URL(req.url).searchParams.get("lang") === "uz" ? "uz" : "ru";
  } catch {
    return "ru";
  }
}

/** Исключение роута → ApiError. Второй аргумент — язык или сам запрос (язык из `?lang=`). */
export function errorResponse(e: unknown, langOrReq: Lang | Request = "ru"): Response {
  const lang = typeof langOrReq === "string" ? langOrReq : langOf(langOrReq);
  if (e instanceof DataError) {
    const retry = e.extra.retryAfterS;
    return apiError(e.code, lang, { ...(retry ? { min: Math.ceil(retry / 60) } : {}), ...(e.extra.minDays ? { days: e.extra.minDays } : {}) },
      retry ? { "retry-after": String(retry) } : {});
  }
  if (e instanceof ZodError) return apiError("bad_request", lang);
  console.error("api internal error", e);
  return apiError("internal", lang);
}

export function sessionIdFrom(req: Request): string {
  const id = req.headers.get("x-session-id");
  if (!id) throw new DataError("bad_request", "x-session-id header is required");
  return id;
}
