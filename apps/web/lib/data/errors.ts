export class DataError extends Error {
  constructor(public readonly code: "not_found" | "bad_request" | "not_configured", message: string) {
    super(message);
  }
}
