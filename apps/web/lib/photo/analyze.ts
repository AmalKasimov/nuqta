// Фото помещения → разбор словами (Claude Sonnet, vision). Цифр модель не даёт: числа у нас только из данных с источником.
import { PhotoRequest, type Lang } from "@nuqta/contracts";
import { apiError, langOf } from "@/lib/http";
import {
  clientIpKey, PHOTO_TOKEN_RESERVE, sessionCookie, sessionFromCookie, WRITE_LIMITS, type RateLimiter, type TokenBudget,
} from "@/lib/rate-limit";
import { replyParams, HAIKU, type LlmClient } from "@/lib/chat/live";
import { STRINGS } from "@/lib/chat/prompts/strings";

/** Фото дороже текста: 10 разборов за 10 минут на сессию, потолок по IP (WRITE_LIMITS.photo). */
export const PHOTO_LIMIT = WRITE_LIMITS.photo.session;

const SYSTEM: Record<Lang, string> = {
  ru: `Ты помогаешь малому бизнесу в Ташкенте оценить помещение до аренды по фотографии.
Опиши только то, что видно на снимке, коротко, 4–6 пунктов списком «- »:
- вход и фасад: с улицы ли вход, ступени, ширина, витрина, место под вывеску;
- состояние помещения или здания;
- что вокруг: магазины, остановки, парковка, тротуар;
- люди на фото: есть ли прохожие и куда они идут — словами, без подсчётов и процентов;
- что уточнить на просмотре.
Никаких чисел, цен, прогнозов выручки и оценок по шкале. Не угадывай адрес. Если на фото не помещение и не улица — скажи об этом одной фразой.
В конце одна фраза: по одному снимку поток людей не оценить, для этого — замер камерой.`,
  uz: `Siz Toshkentdagi kichik biznesga ijaradan oldin joyni surat bo'yicha baholashda yordam berasiz.
Faqat suratda ko'rinayotganini qisqa, 4–6 band ro'yxat («- ») bilan yozing: kirish va fasad, holati, atrofda nima bor, suratdagi odamlar (sanamasdan, so'z bilan), ko'rishda nimani aniqlash kerak.
Hech qanday raqam, narx, daromad prognozi va ball yo'q. Manzilni taxmin qilmang. Suratda joy ham, ko'cha ham bo'lmasa — bir jumla bilan ayting.
Oxirida bitta jumla: bitta suratdan odamlar oqimini baholab bo'lmaydi, buning uchun — kamera bilan o'lchov.`,
  en: `You help small businesses in Tashkent assess premises from a photo before renting.
Describe only what is visible, briefly, as 4–6 points in a "- " list:
- entrance and facade: whether it opens onto the street, steps, width, shop window, room for a sign;
- condition of the premises or building;
- surroundings: shops, stops, parking, pavement;
- people in the photo: whether there are passers-by and where they are heading, in words, without counts or percentages;
- what to clarify at the viewing.
No numbers, prices, revenue forecasts or scores. Do not guess the address. If the photo shows neither premises nor a street, say so in one sentence.
End with one sentence: foot traffic cannot be judged from a single photo, a camera measurement is needed for that. Answer in English.`,
};

export type PhotoDeps = { llm: LlmClient | null; limiter?: RateLimiter; budget?: TokenBudget; timeoutMs?: number };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
/** Первые байты файла по типу: base64 должен декодироваться и быть картинкой заявленного типа, иначе 400 до вызова модели. */
const MAGIC: Record<PhotoRequest["mediaType"], (b: Buffer) => boolean> = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};
export function validImage(image: string, mediaType: PhotoRequest["mediaType"]): boolean {
  if (image.length % 4 !== 0 || !B64_RE.test(image)) return false;
  return MAGIC[mediaType](Buffer.from(image.slice(0, 64), "base64"));
}

export async function handlePhoto(req: Request, deps: PhotoDeps): Promise<Response> {
  const raw: unknown = await req.json().catch(() => null);
  const lang: Lang = langOf(null, raw);
  const parsed = PhotoRequest.safeParse(raw);
  if (!parsed.success || !validImage(parsed.data.image, parsed.data.mediaType)) return apiError("bad_image", lang);
  if (!deps.llm) return apiError("no_model", lang);
  const cookie = sessionFromCookie(req);
  // Нет подписанной cookie — ставим её; такие запросы ещё и считаются вместе по IP (x-session-id можно менять каждый раз).
  const extra: Record<string, string> = cookie.isNew ? { "set-cookie": sessionCookie(cookie.sid) } : {};
  if (deps.limiter) {
    const open = { allowed: true, retryAfterS: 0 };
    const ip = clientIpKey(req);
    const header = req.headers.get("x-session-id");
    const sid = !cookie.isNew ? cookie.sid : header && UUID_RE.test(header) ? header : `nosid:${ip}`;
    const hit = (key: string, l: { limit: number; windowS: number }) => deps.limiter!.hit(key, l.limit, l.windowS).catch(() => open);
    const rs = await Promise.all([
      hit(`photo:sid:${sid}`, PHOTO_LIMIT),
      hit(`photo:${ip}`, WRITE_LIMITS.photo.ip),
      ...(cookie.isNew ? [hit(`photo:nosid:${ip}`, WRITE_LIMITS.photoCookieless.ip)] : []),
    ]);
    const r = rs.find((x) => !x.allowed);
    if (r) return apiError("rate_limited", lang, { min: Math.ceil(r.retryAfterS / 60) }, { "retry-after": String(r.retryAfterS), ...extra });
  }
  // Дневной бюджет токенов, как у чата: резерв до вызова, после — снимается (фактический расход считает meteredLlm).
  let reserved = 0;
  if (deps.budget) {
    const ok = await deps.budget.reserve(PHOTO_TOKEN_RESERVE).catch((e: unknown) => (console.error("token budget unavailable", e), true));
    if (!ok) return apiError("no_model", lang, {}, extra);
    reserved = PHOTO_TOKEN_RESERVE;
  }
  const { image, mediaType, format } = parsed.data;
  const ask = format ? `${lang === "uz" ? "Biznes" : lang === "en" ? "Business" : "Бизнес"}: ${STRINGS[lang].formats[format]}.` : "";
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), deps.timeoutMs ?? 45_000);
    const res = await deps.llm.messages
      .create(
        {
          ...replyParams(HAIKU, 700),
          system: SYSTEM[lang],
          messages: [{ role: "user", content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: image } },
            { type: "text", text: `${ask} ${lang === "uz" ? "Bu joyni ko'rib chiqing." : lang === "en" ? "Review this place." : "Разбери это место."}`.trim() },
          ] }],
        },
        { signal: ctrl.signal },
      )
      .finally(() => clearTimeout(timer));
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (res.stop_reason === "refusal" || !text) return apiError("photo_failed", lang, {}, extra);
    return Response.json({ text }, { headers: { "cache-control": "private, no-store", ...extra } });
  } catch (e) {
    console.error("photo analyze failed", e);
    return apiError("photo_failed", lang, {}, extra);
  } finally {
    if (reserved && deps.budget) void deps.budget.add(-reserved).catch((e: unknown) => console.error("token budget release failed", e));
  }
}
