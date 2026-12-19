import type {
  CompareResponse, Format, MeasureOptionsResponse, MeasurementDetail, MeasurementsListResponse,
  OrderMeasurementRequest, OrderMeasurementResponse, PassportDetail, PlaceDetail, PlaceTeaser, PublicPassport,
  ShortlistRequest, ShortlistResponse, StartPassportRequest, StartPassportResponse,
} from "@nuqta/contracts";

/** Источник данных для роутов docs/08 §2. fixtures и supabase обязаны отдавать одинаковые формы. */
export interface DataSource {
  readonly kind: "fixtures" | "supabase";
  findShortlist(sessionId: string, req: ShortlistRequest): Promise<ShortlistResponse>;
  getPlace(id: string, format?: Format): Promise<PlaceDetail>;
  compare(ids: string[], format?: Format): Promise<CompareResponse>;
  getMeasureOptions(placeId: string): Promise<MeasureOptionsResponse>;
  orderMeasurement(sessionId: string, req: OrderMeasurementRequest): Promise<OrderMeasurementResponse>;
  getMeasurement(id: string): Promise<MeasurementDetail>;
  listMeasurements(sessionId: string): Promise<MeasurementsListResponse>;
  listPlaces(sessionId: string): Promise<PlaceTeaser[]>;
  startPassport(sessionId: string, req: StartPassportRequest): Promise<StartPassportResponse>;
  getPassport(id: string): Promise<PassportDetail>;
  getPublicPassport(token: string): Promise<PublicPassport>;
}
