import type {
  CameraUpload, CameraUploadResponse,
  CompareResponse, Format, Lang, MeasureOptionsResponse, MeasurementDetail, MeasurementsListResponse,
  OrderMeasurementRequest, OrderMeasurementResponse, PassportDetail, PlaceDetail, PlaceTeaser, PublicPassport,
  ShortlistRequest, ShortlistResponse, StartPassportRequest, StartPassportResponse,
} from "@nuqta/contracts";

/** Источник данных для роутов docs/08 §2. fixtures и supabase обязаны отдавать одинаковые формы.
 * `lang` (по умолчанию "ru") — язык всех текстов в ответе: подписи фактов, reason, verdict, title секций. */
export interface DataSource {
  readonly kind: "fixtures" | "supabase";
  findShortlist(sessionId: string, req: ShortlistRequest, lang?: Lang): Promise<ShortlistResponse>;
  getPlace(id: string, format?: Format, lang?: Lang): Promise<PlaceDetail>;
  compare(ids: string[], format?: Format, lang?: Lang): Promise<CompareResponse>;
  getMeasureOptions(placeId: string, lang?: Lang): Promise<MeasureOptionsResponse>;
  orderMeasurement(sessionId: string, req: OrderMeasurementRequest): Promise<OrderMeasurementResponse>;
  /** sessionId задан — чужой заказ = not_found (демо-замеры видны всем). Не задан — без проверки (внутренние вызовы чата). */
  getMeasurement(id: string, lang?: Lang, sessionId?: string): Promise<MeasurementDetail>;
  /** Демо «перемотать»: заказ этой сессии заполняется синтетикой (demo: true) и получает статус done. */
  simulateMeasurement(sessionId: string, id: string, lang?: Lang): Promise<MeasurementDetail>;
  /** Заказ этой сессии, к которому можно подключить камеру; чужой, демо — not_found. */
  assertOwnMeasurement(sessionId: string, id: string): Promise<void>;
  /** Окна камеры (доступ проверен по токену в роуте): повтор окна заменяет его, замер пересчитывается целиком. */
  putCameraWindows(id: string, upload: CameraUpload): Promise<CameraUploadResponse>;
  listMeasurements(sessionId: string, lang?: Lang): Promise<MeasurementsListResponse>;
  listPlaces(sessionId: string, lang?: Lang): Promise<PlaceTeaser[]>;
  startPassport(sessionId: string, req: StartPassportRequest): Promise<StartPassportResponse>;
  /** sessionId задан — паспорт другой сессии = not_found. Не задан — без проверки (внутренние вызовы чата). */
  getPassport(id: string, lang?: Lang, sessionId?: string): Promise<PassportDetail>;
  getPublicPassport(token: string, lang?: Lang): Promise<PublicPassport>;
}
