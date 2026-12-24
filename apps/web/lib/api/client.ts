// Типизированный клиент ко всем роутам docs/08 (тот же домен, cookie nuqta_sid уходит сама).
// Ответы проверяются zod-схемами packages/contracts: форма расходится — ошибка, а не тихий undefined.
import {
  ApiError, CameraTokenResponse, CameraUploadResponse, type CameraUpload, ChatHistoryResponse, ChatThreadsResponse, CompareResponse, DistrictsFeatureCollection, GeocodeResponse,
  GridFeatureCollection, MeasureOptionsResponse, MeasurementDetail, MeasurementsListResponse, OrderMeasurementResponse,
  ParseRequestResponse, PassportDetail, PhotoResponse, type PhotoRequest, PlaceDetail, PlacesListResponse, PublicPassport, ShortlistResponse, StartPassportResponse,
  type ChatRequest, type Format, type Lang, type MeasureDays, type ShortlistRequest, type StartPassportRequest,
} from "@nuqta/contracts";
import type { z } from "zod";
import { readChatEvents, type ChatEvent } from "./sse";

/** Ошибка API: код из `{ error: { code, message } }` (message уже на языке запроса), HTTP-статус и Retry-After. */
export class NuqtaApiError extends Error {
  constructor(public code: string, message: string, public status: number, public retryAfterS?: number) {
    super(message);
    this.name = "NuqtaApiError";
  }
}

export type ApiOptions = { base?: string; sessionId: string; lang?: Lang; fetch?: typeof fetch };

export function createApi(opts: ApiOptions) {
  const base = opts.base ?? "";
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const lang = () => opts.lang ?? "ru";
  const headers = (json = false): Record<string, string> => ({ "x-session-id": opts.sessionId, ...(json ? { "content-type": "application/json" } : {}) });
  const url = (path: string, q: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ lang: lang(), ...q })) if (v !== undefined) p.set(k, v);
    return `${base}${path}?${p.toString()}`;
  };

  async function fail(res: Response): Promise<never> {
    const body: unknown = await res.json().catch(() => null);
    const e = ApiError.safeParse(body);
    const retry = Number(res.headers.get("retry-after")) || undefined;
    throw new NuqtaApiError(e.success ? e.data.error.code : "http_error", e.success ? e.data.error.message : res.statusText, res.status, retry);
  }
  async function get<S extends z.ZodTypeAny>(schema: S, path: string, q?: Record<string, string | undefined>, signal?: AbortSignal): Promise<z.infer<S>> {
    const res = await doFetch(url(path, q), { headers: headers(), credentials: "same-origin", signal });
    if (!res.ok) return fail(res);
    return schema.parse(await res.json());
  }
  async function post<S extends z.ZodTypeAny>(schema: S, path: string, body: unknown, signal?: AbortSignal, extra?: Record<string, string>): Promise<z.infer<S>> {
    const res = await doFetch(`${base}${path}`, { method: "POST", headers: { ...headers(true), ...extra }, credentials: "same-origin", body: JSON.stringify({ lang: lang(), ...(body as object) }), signal });
    if (!res.ok) return fail(res);
    return schema.parse(await res.json());
  }
  const enc = encodeURIComponent;

  return {
    setLang(l: Lang) { opts.lang = l; },
    get sessionId() { return opts.sessionId; },

    /** POST /api/chat → события SSE по мере прихода. Ошибка до стрима (400/429) — NuqtaApiError. */
    async *chat(req: Omit<ChatRequest, "sessionId" | "lang">, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
      const res = await doFetch(`${base}/api/chat`, {
        method: "POST", headers: headers(true), credentials: "same-origin", signal,
        body: JSON.stringify({ ...req, sessionId: opts.sessionId, lang: lang() }),
      });
      if (!res.ok || !res.body) await fail(res);
      yield* readChatEvents(res.body!, signal);
      return;
    },
    chatHistory: (threadId?: string) => get(ChatHistoryResponse, "/api/chat/history", { sessionId: opts.sessionId, threadId }),
    chatThreads: () => get(ChatThreadsResponse, "/api/chat/threads", { sessionId: opts.sessionId }),
    geocode: (q: string, signal?: AbortSignal) => get(GeocodeResponse, "/api/geocode", { q }, signal),
    /** Ближайший дом к точке (геопозиция телефона). */
    reverseGeocode: (lat: number, lon: number) => get(GeocodeResponse, "/api/geocode", { lat: String(lat), lon: String(lon) }),
    /** Разбор фото помещения словами (Claude). */
    photo: (req: Omit<PhotoRequest, "lang">) => post(PhotoResponse, "/api/photo", req),

    parseRequest: (text: string) => post(ParseRequestResponse, "/api/requests/parse", { text }),
    shortlist: (req: ShortlistRequest) => post(ShortlistResponse, "/api/shortlists", req),
    place: (placeId: string, format?: Format) => get(PlaceDetail, `/api/places/${enc(placeId)}`, { format }),
    places: () => get(PlacesListResponse, "/api/places", { sessionId: opts.sessionId }),
    compare: (ids: string[], format?: Format) => get(CompareResponse, "/api/compare", { ids: ids.join(","), format }),
    measureOptions: (placeId: string) => get(MeasureOptionsResponse, `/api/places/${enc(placeId)}/measure-options`),
    orderMeasurement: (placeId: string, days: MeasureDays, startDate: string) => post(OrderMeasurementResponse, "/api/measurements", { placeId, days, startDate }),
    measurement: (id: string) => get(MeasurementDetail, `/api/measurements/${enc(id)}`),
    measurements: () => get(MeasurementsListResponse, "/api/measurements", { sessionId: opts.sessionId }),
    /** Ключ, с которым камера шлёт окна в этот замер. */
    cameraToken: (id: string) => post(CameraTokenResponse, `/api/measurements/${enc(id)}/camera`, {}),
    /** Законченные окна камеры; ключ — из cameraToken. */
    sendCameraWindows: (id: string, token: string, body: CameraUpload) => post(CameraUploadResponse, `/api/measurements/${enc(id)}/camera/windows`, body, undefined, { authorization: `Bearer ${token}` }),
    simulateMeasurement: (id: string) => post(MeasurementDetail, `/api/measurements/${enc(id)}/simulate`, {}),
    startPassport: (req: StartPassportRequest) => post(StartPassportResponse, "/api/passports", req),
    passport: (id: string) => get(PassportDetail, `/api/passports/${enc(id)}`),
    publicPassport: (token: string) => get(PublicPassport, `/api/p/${enc(token)}`),
    mapGrid: (format?: Format) => get(GridFeatureCollection, "/api/map/grid", { format }),
    mapDistricts: (format?: Format) => get(DistrictsFeatureCollection, "/api/map/districts", { format }),
  };
}
export type NuqtaApi = ReturnType<typeof createApi>;
