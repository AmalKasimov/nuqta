// Общие ответы роутов: ошибки в форме ApiError docs/08.
// Код — snake_case, текст — из словаря ниже на языке запроса. Сырые тексты zod, Supabase и исключений наружу не уходят (аудит 20.12, п. 7).
import type { Lang } from "@nuqta/contracts";
import { DEMO_SESSION_ID } from "@nuqta/db";
import { ZodError } from "zod";
import { DataError, type DataErrorCode } from "./data/errors";
import { sessionFromCookie } from "./rate-limit";

/** Коды только уровня HTTP (не из источника данных): тип тела, размер, фото. */
export type HttpErrorCode = "unauthorized" | "unsupported_media_type" | "too_large" | "bad_image" | "no_model" | "photo_failed";
export type ApiErrorCode = DataErrorCode | HttpErrorCode | "internal";

const STATUS: Record<ApiErrorCode, number> = {
  not_found: 404, bad_request: 400, bad_date: 400, min_days: 400, rate_limited: 429, not_configured: 503, internal: 500,
  unauthorized: 401, unsupported_media_type: 415, too_large: 413, bad_image: 400, no_model: 503, photo_failed: 502,
};

/** Ошибка уровня HTTP из роута; errorResponse отдаёт её кодом из словаря. */
export class HttpError extends Error {
  constructor(public readonly code: HttpErrorCode, message: string = code) {
    super(message);
  }
}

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
    unauthorized: () => "Ключ камеры не подходит. Возьмите новую команду на странице замера.",
    unsupported_media_type: () => "Запрос должен быть в формате JSON.",
    too_large: () => "Запрос слишком большой.",
    bad_image: () => "Не смог прочитать фото. Подойдут JPG, PNG или WebP до 4 МБ.",
    no_model: () => "Разбор фото работает с подключённым Claude. Сейчас демо-режим — пришлите адрес, и я посчитаю место по данным.",
    photo_failed: () => "Не получилось разобрать фото. Попробуйте ещё раз или другой снимок.",
  },
  uz: {
    bad_request: () => "So'rovni tushunib bo'lmadi. Ma'lumotlarni tekshirib, qayta urinib ko'ring.",
    bad_date: () => "Bunday sana yo'q yoki u o'tib ketgan. Bugundan boshlab sana tanlang.",
    min_days: (v) => `Eng kam o'lchov — ${v.days ?? 3} kun: kamerani o'rnatish va yechish pul turadi.`,
    not_found: () => "Topilmadi. Havola eskirgan bo'lishi mumkin.",
    rate_limited: (v) => `Juda ko'p so'rov. ${v.min ?? 1} daqiqadan keyin urinib ko'ring.`,
    not_configured: () => "Xizmat vaqtincha ishlamayapti.",
    internal: () => "Nimadir xato ketdi. Qayta urinib ko'ring.",
    unauthorized: () => "Kamera kaliti mos kelmadi. O'lchov sahifasidan yangi buyruqni oling.",
    unsupported_media_type: () => "So'rov JSON formatida bo'lishi kerak.",
    too_large: () => "So'rov juda katta.",
    bad_image: () => "Suratni o'qib bo'lmadi. JPG, PNG yoki WebP, 4 MB gacha.",
    no_model: () => "Suratni tahlil qilish Claude ulanganda ishlaydi. Hozir demo rejim — manzilni yuboring, joyni ma'lumotlar bo'yicha hisoblayman.",
    photo_failed: () => "Suratni tahlil qilib bo'lmadi. Yana urinib ko'ring yoki boshqa surat yuboring.",
  },
  en: {
    bad_request: () => "Could not read the request. Check the details and try again.",
    bad_date: () => "This date does not exist or has passed. Choose a start date from today onwards.",
    min_days: (v) => `The minimum measurement is ${v.days ?? 3} days: installing and removing the camera costs money.`,
    not_found: () => "Not found. The link may be out of date.",
    rate_limited: (v) => `Too many requests in a row. Try again in ${v.min ?? 1} min.`,
    not_configured: () => "The service is temporarily unavailable.",
    internal: () => "Something went wrong. Try again.",
    unauthorized: () => "The camera key does not match. Get a new command on the measurement page.",
    unsupported_media_type: () => "The request must be in JSON format.",
    too_large: () => "The request is too large.",
    bad_image: () => "Could not read the photo. Use JPG, PNG or WebP up to 4 MB.",
    no_model: () => "Photo review works when Claude is connected. This is demo mode: send an address and I will score the place from the data.",
    photo_failed: () => "Could not review the photo. Try again or send another picture.",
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
  if (fromBody === "uz" || fromBody === "ru" || fromBody === "en") return fromBody;
  try {
    const q = req && new URL(req.url).searchParams.get("lang");
    return q === "uz" || q === "en" ? q : "ru";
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
  if (e instanceof HttpError) return apiError(e.code, lang);
  if (e instanceof ZodError) return apiError("bad_request", lang);
  console.error("api internal error", e);
  return apiError("internal", lang);
}

/** Ответы с данными сессии: не кэшировать ни в CDN, ни в браузере. */
export const PRIVATE_NO_STORE = { "cache-control": "private, no-store" } as const;
export function privateJson(body: unknown, init: ResponseInit = {}): Response {
  return Response.json(body, { ...init, headers: { ...PRIVATE_NO_STORE, ...(init.headers as Record<string, string> | undefined) } });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Id сессии от клиента (x-session-id, ?sessionId=, тело) — аудит M2:
 * - зарезервированный демо-id ("demo") клиенту не принадлежит никогда: демо-данные только на чтение для всех;
 * - новые сессии — только uuid (фронт генерирует crypto.randomUUID()), короткий id угадывается;
 * - старый не-uuid id принимается, только если совпадает с подписанной cookie nuqta_sid этого браузера. */
export function checkSessionId(req: Request, id: string | null | undefined): string {
  if (!id) throw new DataError("bad_request", "session id is required");
  if (id === DEMO_SESSION_ID) throw new DataError("bad_request", "reserved session id");
  if (UUID_RE.test(id)) return id;
  const c = sessionFromCookie(req);
  if (!c.isNew && c.sid === id) return id;
  throw new DataError("bad_request", "session id must be a uuid");
}

export function sessionIdFrom(req: Request): string {
  const id = req.headers.get("x-session-id");
  if (!id) throw new DataError("bad_request", "x-session-id header is required");
  return checkSessionId(req, id);
}

/** Тело только JSON: иначе 415 (аудит, /api/chat и /api/requests/parse). */
export function requireJson(req: Request): void {
  const ct = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (ct !== "application/json") throw new HttpError("unsupported_media_type", `content-type must be application/json, got ${ct || "none"}`);
}

/** Прочитать тело не длиннее maxBytes (сначала content-length, потом фактическая длина); длиннее — 413. */
export async function readBodyLimited(req: Request, maxBytes: number): Promise<string> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new HttpError("too_large", `body over ${maxBytes} bytes`);
  const text = await req.text();
  if (Buffer.byteLength(text) > maxBytes) throw new HttpError("too_large", `body over ${maxBytes} bytes`);
  return text;
}
