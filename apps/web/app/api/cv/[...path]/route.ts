// Прокси к services/cv/serve.py (камеры по ссылке). Включается только переменной CV_SERVICE_URL — на проде её нет,
// поэтому посторонний не заставит сервер ходить по чужим адресам. Без неё список камер пустой, enabled: false.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };
const STREAM = /^sources\/[a-z0-9]{1,40}\/stream$/;
const NO_STORE = { "cache-control": "no-store" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });

export async function GET(req: Request, { params }: Ctx): Promise<Response> {
  const path = (await params).path.join("/");
  if (path !== "sources" && !STREAM.test(path)) return json({ error: "not_found" }, 404);
  const base = process.env.CV_SERVICE_URL;
  if (!base) return path === "sources" ? json({ enabled: false, items: [] }) : json({ error: "disabled" }, 404);
  try {
    const res = await fetch(`${base}/${path}`, { signal: req.signal, cache: "no-store" });
    return new Response(res.body, { status: res.status, headers: { ...NO_STORE, "content-type": res.headers.get("content-type") ?? "application/json", "x-accel-buffering": "no" } });
  } catch {
    // Обработчик не запущен — вкладка работает без камер по ссылке.
    return path === "sources" ? json({ enabled: false, items: [] }) : json({ error: "offline" }, 502);
  }
}

export async function POST(req: Request, { params }: Ctx): Promise<Response> {
  const path = (await params).path.join("/");
  const base = process.env.CV_SERVICE_URL;
  if (path !== "sources" || !base) return json({ error: "disabled" }, 404);
  if (!req.headers.get("content-type")?.includes("application/json")) return json({ error: "bad_request" }, 415);
  const body = await req.text();
  if (body.length > 4000) return json({ error: "bad_request" }, 413);
  try {
    const res = await fetch(`${base}/sources`, { method: "POST", headers: { "content-type": "application/json" }, body });
    return json(await res.json(), res.status);
  } catch {
    return json({ error: "offline" }, 502);
  }
}
