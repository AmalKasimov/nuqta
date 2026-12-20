/** Код ошибки API (snake_case, docs/08). Текст для человека берётся из словаря lib/http.ts, а не из message. */
export type DataErrorCode = "not_found" | "bad_request" | "bad_date" | "min_days" | "rate_limited" | "not_configured";

export class DataError extends Error {
  constructor(
    public readonly code: DataErrorCode,
    message: string,
    public readonly extra: { retryAfterS?: number; minDays?: number } = {},
  ) {
    super(message);
  }
}
