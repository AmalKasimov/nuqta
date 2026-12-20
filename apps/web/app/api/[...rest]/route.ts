import { apiError, langOf } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Неизвестный /api/* → JSON 404 `{ error: { code: "not_found", message } }` вместо HTML-страницы Next. */
const notFound = (req: Request) => apiError("not_found", langOf(req), {}, { "cache-control": "no-store" });

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
export const HEAD = notFound;
export const OPTIONS = notFound;
