// Фото помещения → разбор словами (Claude Sonnet, vision). Цифр модель не даёт: числа у нас только из данных с источником.
import { PhotoRequest, type Lang } from "@nuqta/contracts";
import { clientIpKey, sessionFromCookie, WRITE_LIMITS, type RateLimiter } from "@/lib/rate-limit";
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
};

const ERR: Record<Lang, { noModel: string; failed: string; rate: string; bad: string }> = {
  ru: {
    noModel: "Разбор фото работает с подключённым Claude. Сейчас демо-режим — пришлите адрес, и я посчитаю место по данным.",
    failed: "Не получилось разобрать фото. Попробуйте ещё раз или другой снимок.",
    rate: "Слишком много фото подряд. Попробуйте через {min} мин.",
    bad: "Не смог прочитать фото. Подойдут JPG, PNG или WebP до 4 МБ.",
  },
  uz: {
    noModel: "Suratni tahlil qilish Claude ulanganda ishlaydi. Hozir demo rejim — manzilni yuboring, joyni ma'lumotlar bo'yicha hisoblayman.",
    failed: "Suratni tahlil qilib bo'lmadi. Yana urinib ko'ring yoki boshqa surat yuboring.",
    rate: "Juda ko'p surat. {min} daqiqadan keyin urinib ko'ring.",
    bad: "Suratni o'qib bo'lmadi. JPG, PNG yoki WebP, 4 MB gacha.",
  },
};

export type PhotoDeps = { llm: LlmClient | null; limiter?: RateLimiter; timeoutMs?: number };

const err = (code: string, message: string, status: number, headers: Record<string, string> = {}) =>
  Response.json({ error: { code, message } }, { status, headers });

export async function handlePhoto(req: Request, deps: PhotoDeps): Promise<Response> {
  const raw: unknown = await req.json().catch(() => null);
  const lang: Lang = (raw as { lang?: unknown } | null)?.lang === "uz" ? "uz" : "ru";
  const parsed = PhotoRequest.safeParse(raw);
  if (!parsed.success) return err("bad_request", ERR[lang].bad, 400);
  if (!deps.llm) return err("no_model", ERR[lang].noModel, 503);
  if (deps.limiter) {
    const open = { allowed: true, retryAfterS: 0 };
    const cookie = sessionFromCookie(req);
    // Сессия: cookie nuqta_sid, иначе x-session-id; без обеих — все такие запросы с IP считаются одной сессией.
    const sid = !cookie.isNew ? cookie.sid : req.headers.get("x-session-id") ?? `nosid:${clientIpKey(req)}`;
    const ip = WRITE_LIMITS.photo.ip;
    const rs = await Promise.all([
      deps.limiter.hit(`photo:sid:${sid}`, PHOTO_LIMIT.limit, PHOTO_LIMIT.windowS).catch(() => open),
      deps.limiter.hit(`photo:${clientIpKey(req)}`, ip.limit, ip.windowS).catch(() => open),
    ]);
    const r = rs.find((x) => !x.allowed) ?? open;
    if (!r.allowed) return err("rate_limited", ERR[lang].rate.replace("{min}", String(Math.ceil(r.retryAfterS / 60))), 429, { "retry-after": String(r.retryAfterS) });
  }
  const { image, mediaType, format } = parsed.data;
  const ask = format ? `${lang === "uz" ? "Biznes" : "Бизнес"}: ${STRINGS[lang].formats[format]}.` : "";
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
            { type: "text", text: `${ask} ${lang === "uz" ? "Bu joyni ko'rib chiqing." : "Разбери это место."}`.trim() },
          ] }],
        },
        { signal: ctrl.signal },
      )
      .finally(() => clearTimeout(timer));
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (res.stop_reason === "refusal" || !text) return err("photo_failed", ERR[lang].failed, 502);
    return Response.json({ text });
  } catch (e) {
    console.error("photo analyze failed", e);
    return err("photo_failed", ERR[lang].failed, 502);
  }
}
