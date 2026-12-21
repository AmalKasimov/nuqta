// Бот-консультант замера (amal-patch-02, docs/11). Всё за флагом SALES_BOT: профиль бизнеса после результата → КП на замер,
// после 3-дневного замера без выходных — одно предложение продлить. Цены и правила — в коде, модель их не выбирает.
import type { BusinessProfile, BusinessProfileSlots, Card, CardAction, Format, Lang, MeasureOption, Question, Slots } from "@nuqta/contracts";
import { EXTEND_3_TO_7_UZS, salesOptions, USD_RATE_AS_OF, USD_RATE_UZS, type TariffId } from "@nuqta/measure";
import { DONT_KNOW_RE, normApostrophes } from "./text";

/** Пять вопросов профиля по порядку (docs/11 §2); остальные слоты необязательны. */
export const PROFILE_KEYS = ["concept", "avgCheck", "audience", "peak", "stage"] as const;
export type ProfileKey = (typeof PROFILE_KEYS)[number];
export const PROFILE_SLOT = "profile";
/** Слот вопроса «соберу профиль?»: да / потом. */
export const OFFER_SLOT = "profileOffer";

type Opt = { value: string; label: string };
type Q = { text: string; label: string; options: Opt[] };

const Q_RU: Record<ProfileKey, Q> = {
  concept: { label: "Концепция", text: "Чем будете отличаться? Пара слов о концепции", options: [
    { value: "chain", label: "Сетевой / франшиза" }, { value: "own", label: "Свой бренд" }, { value: "econ", label: "Эконом" }, { value: "premium", label: "Премиум" },
  ] },
  avgCheck: { label: "Средний чек", text: "Какой средний чек планируете?", options: [
    { value: "lt30", label: "до 30k" }, { value: "30_60", label: "30–60k" }, { value: "60_120", label: "60–120k" }, { value: "gt120", label: "больше 120k" },
  ] },
  audience: { label: "Основной клиент", text: "Кто ваш основной клиент?", options: [
    { value: "students", label: "Студенты" }, { value: "office", label: "Офисные" }, { value: "families", label: "Семьи с детьми" },
    { value: "residents", label: "Жители района" }, { value: "drivers", label: "Проезжающие на машине" },
  ] },
  peak: { label: "Основная выручка", text: "Когда у вас должна быть основная выручка?", options: [
    { value: "morning", label: "Утро до 11" }, { value: "lunch", label: "Обед" }, { value: "evening", label: "Вечер" }, { value: "weekend", label: "Выходные" },
  ] },
  stage: { label: "Адресов на выбор", text: "Сколько адресов сейчас рассматриваете?", options: [
    { value: "one", label: "Один" }, { value: "few", label: "2–3" }, { value: "many", label: "Больше" }, { value: "searching", label: "Ещё ищу" },
  ] },
};
const Q_UZ: Record<ProfileKey, Q> = {
  concept: { label: "Konsepsiya", text: "Nimasi bilan ajralib turasiz? Konsepsiya haqida bir-ikki so'z", options: [
    { value: "chain", label: "Tarmoq / franshiza" }, { value: "own", label: "O'z brendim" }, { value: "econ", label: "Ekonom" }, { value: "premium", label: "Premium" },
  ] },
  avgCheck: { label: "O'rtacha chek", text: "O'rtacha chek qancha bo'ladi?", options: [
    { value: "lt30", label: "30k gacha" }, { value: "30_60", label: "30–60k" }, { value: "60_120", label: "60–120k" }, { value: "gt120", label: "120k dan ko'p" },
  ] },
  audience: { label: "Asosiy mijoz", text: "Asosiy mijozingiz kim?", options: [
    { value: "students", label: "Talabalar" }, { value: "office", label: "Ofis xodimlari" }, { value: "families", label: "Bolali oilalar" },
    { value: "residents", label: "Mahalla aholisi" }, { value: "drivers", label: "Mashinada o'tuvchilar" },
  ] },
  peak: { label: "Asosiy tushum", text: "Asosiy tushum qachon bo'lishi kerak?", options: [
    { value: "morning", label: "Ertalab 11 gacha" }, { value: "lunch", label: "Tushlik" }, { value: "evening", label: "Kechqurun" }, { value: "weekend", label: "Dam olish kunlari" },
  ] },
  stage: { label: "Ko'rilayotgan manzillar", text: "Hozir nechta manzilni ko'ryapsiz?", options: [
    { value: "one", label: "Bitta" }, { value: "few", label: "2–3" }, { value: "many", label: "Ko'proq" }, { value: "searching", label: "Hali qidiryapman" },
  ] },
};
const Q_EN: Record<ProfileKey, Q> = {
  concept: { label: "Concept", text: "What will set you apart? A few words about the concept", options: [
    { value: "chain", label: "Chain / franchise" }, { value: "own", label: "My own brand" }, { value: "econ", label: "Budget" }, { value: "premium", label: "Premium" },
  ] },
  avgCheck: { label: "Average spend", text: "What average spend do you plan, in UZS?", options: [
    { value: "lt30", label: "up to 30k" }, { value: "30_60", label: "30–60k" }, { value: "60_120", label: "60–120k" }, { value: "gt120", label: "over 120k" },
  ] },
  audience: { label: "Main customer", text: "Who is your main customer?", options: [
    { value: "students", label: "Students" }, { value: "office", label: "Office workers" }, { value: "families", label: "Families with children" },
    { value: "residents", label: "Local residents" }, { value: "drivers", label: "People driving by" },
  ] },
  peak: { label: "Main revenue", text: "When should you earn most of your revenue?", options: [
    { value: "morning", label: "Morning until 11" }, { value: "lunch", label: "Lunch" }, { value: "evening", label: "Evening" }, { value: "weekend", label: "Weekends" },
  ] },
  stage: { label: "Addresses considered", text: "How many addresses are you considering now?", options: [
    { value: "one", label: "One" }, { value: "few", label: "2–3" }, { value: "many", label: "More" }, { value: "searching", label: "Still looking" },
  ] },
};
const QS: Record<Lang, Record<ProfileKey, Q>> = { ru: Q_RU, uz: Q_UZ, en: Q_EN };

const T = {
  ru: {
    offer: "Хотите, соберу профиль вашего бизнеса и подберу замер камерой под него? 5 вопросов, 1 минута.",
    yes: "Давайте", later: "Потом",
    laterText: "Хорошо. Если понадобится — напишите «профиль бизнеса», соберу за минуту.",
    titleIn: (f: string, where: string) => (where ? `${f}, ${where}` : f),
    formats: { coffee: "Кофейня", lavash: "Фастфуд", pharmacy: "Аптека", minimarket: "Минимаркет", other: "Бизнес" } as Record<string, string>,
    peakWin: { morning: "утром до 11", lunch: "в обед 12–14", evening: "вечером 18–21", weekend: "в выходные" } as Record<string, string>,
    hint: (aud: string, peak: string) => `${aud}, основной поток ${peak}`,
    checks: {
      peak: (w: string) => `Поток у двери ${w}`,
      office: "Доля людей 25–44 в потоке", students: "Доля молодёжи 15–24 в потоке", families: "Сколько проходит семей с детьми",
      residents: "Сколько людей проходит по будням вечером", drivers: "Машины у входа и их класс",
      cluster: "Сколько потока уходит к соседям общепита",
    } as Record<string, string | ((w: string) => string)>,
    reason: {
      f3: "Вы выбираете из 2–3 адресов: неделя на каждом рядом сравнит их честно, и это дешевле, чем три недели по отдельности",
      chain: "У вас больше трёх адресов: подписка сети держит камеры на двух точках сразу",
      m1: "Открываетесь не скоро и вкладываете много: месяц покажет тренд и сезон",
      w1: "Ваш пик — вечер или выходные, за 3 будних дня их не увидеть, поэтому неделя",
      w1cluster: "У кофеен и фастфуда поток сильно меняется в выходные, за 3 будних дня их не увидеть, поэтому неделя",
      d3: "Клиенты у вас будничные и адрес один: 3 дней хватит, чтобы увидеть поток у двери",
    } as Record<TariffId | "w1cluster", string>,
    minDays: "Меньше 3 дней не продаём: монтаж и демонтаж — выезд двух человек, за 1 день вы платили бы за установку, а не за данные.",
    recommend: (label: string, price: string) => `Рекомендую: ${label} — ${price} сум.`,
    pitchPlace: (title: string) => `Камеру ставим у двери: ${title}.`,
    editProfile: "Изменить профиль", order: "Подобрать замер",
    assumed: "предположение",
    extLabel: "Продлить до недели", extGives: "Камера уже стоит, повторного монтажа нет",
    extText: (peak: string) => `Будни посчитали: пик у двери ${peak}. Выходных в данных нет, а для вашего формата они важны. Продлить до недели — доплата ${fmt(EXTEND_3_TO_7_UZS)} сум, камера уже стоит, монтажа заново нет.`,
    extDone: `Продление до недели — доплата ${fmt(EXTEND_3_TO_7_UZS)} сум, камера остаётся на месте. Из чата его пока не оформить: продление подтверждает оператор, замер сейчас идёт на 3 дня.`,
  },
  uz: {
    offer: "Biznesingiz profilini tuzib, unga mos kamera o'lchovini tanlab beraymi? 5 ta savol, 1 daqiqa.",
    yes: "Mayli", later: "Keyinroq",
    laterText: "Yaxshi. Kerak bo'lsa — «biznes profili» deb yozing, bir daqiqada tuzaman.",
    titleIn: (f: string, where: string) => (where ? `${f}, ${where}` : f),
    formats: { coffee: "Qahvaxona", lavash: "Fastfud", pharmacy: "Dorixona", minimarket: "Minimarket", other: "Biznes" } as Record<string, string>,
    peakWin: { morning: "ertalab 11 gacha", lunch: "tushlikda 12–14", evening: "kechqurun 18–21", weekend: "dam olish kunlari" } as Record<string, string>,
    hint: (aud: string, peak: string) => `${aud}, asosiy oqim ${peak}`,
    checks: {
      peak: (w: string) => `Eshik oldidagi oqim ${w}`,
      office: "Oqimda 25–44 yoshlilar ulushi", students: "Oqimda 15–24 yoshli yoshlar ulushi", families: "Bolali oilalar qancha o'tadi",
      residents: "Ish kunlari kechqurun qancha odam o'tadi", drivers: "Kirish oldidagi mashinalar va ularning sinfi",
      cluster: "Oqimning qancha qismi qo'shni ovqatlanish joylariga ketadi",
    } as Record<string, string | ((w: string) => string)>,
    reason: {
      f3: "Siz 2–3 manzil orasidan tanlayapsiz: har birida bir hafta ularni halol taqqoslaydi va uch haftani alohida olishdan arzon",
      chain: "Manzillar uchtadan ko'p: tarmoq obunasi ikki nuqtada kamerani bir vaqtda ushlab turadi",
      m1: "Tez ochilmaysiz va ko'p sarmoya kiritasiz: bir oy trend va mavsumni ko'rsatadi",
      w1: "Eng gavjum vaqtingiz kechqurun yoki dam olish kunlari, 3 ish kunida ular ko'rinmaydi, shuning uchun bir hafta",
      w1cluster: "Qahvaxona va fastfudda oqim dam olish kunlari ancha o'zgaradi, 3 ish kunida ular ko'rinmaydi, shuning uchun bir hafta",
      d3: "Mijozlaringiz ish kunlari keladi va manzil bitta: eshik oldidagi oqimni ko'rish uchun 3 kun yetarli",
    } as Record<TariffId | "w1cluster", string>,
    minDays: "3 kundan kam sotmaymiz: o'rnatish va yechish — ikki kishining chiqishi, 1 kunda siz ma'lumot uchun emas, o'rnatish uchun to'lardingiz.",
    recommend: (label: string, price: string) => `Tavsiya: ${label} — ${price} so'm.`,
    pitchPlace: (title: string) => `Kamerani eshik oldiga qo'yamiz: ${title}.`,
    editProfile: "Profilni o'zgartirish", order: "O'lchovni tanlash",
    assumed: "taxmin",
    extLabel: "Bir haftagacha uzaytirish", extGives: "Kamera allaqachon turibdi, qayta o'rnatish yo'q",
    extText: (peak: string) => `Ish kunlarini hisobladik: eshik oldida eng gavjum vaqt ${peak}. Dam olish kunlari ma'lumotda yo'q, sizning formatingiz uchun esa ular muhim. Bir haftagacha uzaytirish — qo'shimcha ${fmt(EXTEND_3_TO_7_UZS)} so'm, kamera turibdi, qayta o'rnatish yo'q.`,
    extDone: `Bir haftagacha uzaytirish — qo'shimcha ${fmt(EXTEND_3_TO_7_UZS)} so'm, kamera joyida qoladi. Uni chatdan hozircha rasmiylashtirib bo'lmaydi: uzaytirishni operator tasdiqlaydi, o'lchov hozir 3 kunga.`,
  },
  en: {
    offer: "Shall I put together your business profile and choose a camera measurement to match? 5 questions, 1 minute.",
    yes: "Let's do it", later: "Later",
    laterText: "All right. If you need it, type business profile and I will put it together in a minute.",
    titleIn: (f: string, where: string) => (where ? `${f}, ${where}` : f),
    formats: { coffee: "Coffee shop", lavash: "Fast food", pharmacy: "Pharmacy", minimarket: "Minimarket", other: "Business" } as Record<string, string>,
    peakWin: { morning: "in the morning until 11", lunch: "at lunch 12–14", evening: "in the evening 18–21", weekend: "on weekends" } as Record<string, string>,
    hint: (aud: string, peak: string) => `${aud}, main traffic ${peak}`,
    checks: {
      peak: (w: string) => `Traffic at the door ${w}`,
      office: "Share of people aged 25–44 in the traffic", students: "Share of young people aged 15–24 in the traffic", families: "How many families with children pass by",
      residents: "How many people pass on weekday evenings", drivers: "Cars at the entrance and their class",
      cluster: "How much of the traffic goes to nearby food spots",
    } as Record<string, string | ((w: string) => string)>,
    reason: {
      f3: "You are choosing between 2–3 addresses: a week at each compares them fairly and costs less than three separate weeks",
      chain: "You have more than three addresses: a chain subscription keeps cameras at two locations at once",
      m1: "You are not opening soon and are investing a lot: a month shows the trend and the season",
      w1: "Your peak is in the evening or on weekends, and 3 weekdays would miss it, so a week fits better",
      w1cluster: "Traffic at coffee shops and fast food changes a lot on weekends, and 3 weekdays would miss it, so a week fits better",
      d3: "Your customers come on weekdays and you have one address: 3 days are enough to see the traffic at the door",
    } as Record<TariffId | "w1cluster", string>,
    minDays: "We do not sell less than 3 days: installation and removal take a visit by two people, so for 1 day you would pay for the installation, not for data.",
    recommend: (label: string, price: string) => `I recommend: ${label}, ${price} UZS.`,
    pitchPlace: (title: string) => `We put the camera at the door: ${title}.`,
    editProfile: "Edit profile", order: "Choose a measurement",
    assumed: "assumption",
    extLabel: "Extend to a week", extGives: "The camera is already in place, no new installation",
    extText: (peak: string) => `Weekdays are counted: the peak at the door is ${peak}. There is no weekend data, and it matters for your format. Extending to a week costs ${fmt(EXTEND_3_TO_7_UZS)} UZS more; the camera is already in place, so there is no new installation.`,
    extDone: `Extending to a week costs ${fmt(EXTEND_3_TO_7_UZS)} UZS more, and the camera stays in place. It cannot be arranged from the chat yet: an operator confirms the extension, and the measurement is currently set for 3 days.`,
  },
};

/** 790 000 — разделитель тысяч неразрывный пробел. */
export function fmt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

const CLUSTER_FORMATS = new Set<Format | "other">(["coffee", "lavash"]);

/** Тариф по правилу docs/11 §5 (по порядку). */
export function recommendTariff(p: BusinessProfileSlots, format?: Format | "other"): TariffId {
  if (p.stage === "few") return "f3";
  if (p.stage === "many") return "chain";
  if (p.openBy === "later" && (p.capexUsd ?? 0) > 40_000) return "m1";
  const peaks = peaksOf(p);
  if (peaks.includes("evening") || peaks.includes("weekend") || (format && CLUSTER_FORMATS.has(format))) return "w1";
  return "d3";
}

/** Пик — одно или несколько значений через запятую («evening,weekend»): «семьи, пик вечером и в выходные». */
export const peaksOf = (p: BusinessProfileSlots | undefined): string[] => (p?.peak ?? "").split(",").filter((x) => x && x !== UNKNOWN);

export const nextProfileKey = (p: BusinessProfileSlots | undefined): ProfileKey | undefined => PROFILE_KEYS.find((k) => !p?.[k]);

export function profileQuestionCard(id: string, key: ProfileKey, lang: Lang): Card {
  const q = QS[lang][key];
  return { type: "question", id, slot: `${PROFILE_SLOT}.${key}`, text: q.text, allowFree: true, options: q.options };
}

export function profileOfferCard(id: string, lang: Lang): Card {
  return { type: "question", id, slot: OFFER_SLOT, text: T[lang].offer, allowFree: false, options: [{ value: "yes", label: T[lang].yes }, { value: "later", label: T[lang].later }] };
}
export const profileOfferText = (lang: Lang) => T[lang].offer;
export const profileLaterText = (lang: Lang) => T[lang].laterText;

/** Ответ не распознан или «не знаю»: вопрос считается заданным, в профиль и подбор тарифа не идёт. */
export const UNKNOWN = "unknown";

/** Свободный текст ответа → значение кнопки. Порядок важен: первое совпадение. */
const FREE: Record<ProfileKey, [RegExp, string][]> = {
  concept: [
    [/сет[ьи]|франшиз|tarmoq|franshiza|chain|franchise/i, "chain"],
    [/премиум|дорог|элит|premium|qimmat|upscale/i, "premium"],
    [/эконом|дешев|дёшев|бюджетн|недорог|ekonom|arzon|budget|cheap|affordable/i, "econ"],
    [/(?<![\p{L}])сво[йяёю](?![\p{L}])|собственн|o'z\s+brend|\bown\b/iu, "own"],
  ],
  stage: [
    [/ищу|пока\s+нет|ещё\s+не|еще\s+не|qidir|looking|searching|none/i, "searching"],
    [/дв[аеу]|тр[иеё]|2\s*[-–—]?\s*3|несколько|пар[ау]|ikki|uch|bir\s+nechta|\btwo\b|\bthree\b|several|couple/i, "few"],
    [/много|больше|десят|[4-9]\s*(?:\+|и\s+больше|адрес|$)|ko'p|\bmany\b|\bmore\b/i, "many"],
    [/один|одна|одно|только\s+(?:этот|это)|^\s*1\s*$|bitta|faqat|\bone\b|\bonly\b/i, "one"],
  ],
  audience: [
    [/студент|школьн|молод|talaba|yosh|student|\byoung/i, "students"],
    [/офис|сотрудник|работа|ofis|xodim|office|worker/i, "office"],
    [/сем[ьеи]|дет|мам|oila|bola|famil|child|kids/i, "families"],
    [/жител|сосед|район|дом|aholi|mahalla|resident|\blocals?\b/i, "residents"],
    [/машин|водител|авто|проезж|mashina|haydovchi|driver|driving|\bcars?\b/i, "drivers"],
  ],
  peak: [
    [/выходн|суббот|воскрес|dam\s+olish|shanba|yakshanba|weekend|saturday|sunday/i, "weekend"],
    [/вечер|ночь|после\s+работы|kechqurun|kech|evening|night|after\s+work/i, "evening"],
    [/обед|днём|днем|полдень|tushlik|kunduz|lunch|midday|noon/i, "lunch"],
    [/утр|завтрак|до\s+11|ertalab|nonushta|morning|breakfast/i, "morning"],
  ],
  avgCheck: [],
};

/** Средний чек числом: «50k», «50 тысяч», «45 000 сум» → корзина кнопок (тысячи сумов). */
function checkBucket(text: string): string | undefined {
  const m = /(\d+(?:[.,]\d+)?)\s*(k|к|тыс\w*|ming)?/i.exec(text.replace(/(\d)[\s\u00a0](?=\d{3}\b)/g, "$1"));
  if (!m) return undefined;
  let n = Number(m[1]!.replace(",", "."));
  if (!m[2] && n >= 1000) n /= 1000; // 45000 → 45k
  if (!Number.isFinite(n) || n <= 0) return undefined;
  return n < 30 ? "lt30" : n < 60 ? "30_60" : n <= 120 ? "60_120" : "gt120";
}

/** Свободный ответ → значение кнопки; «не знаю» и нераспознанное → UNKNOWN. Концепция — свой текст, коротко. */
export function profileValue(key: ProfileKey, raw: string, lang: Lang = "ru"): string {
  const text = raw.trim();
  const byLabel = QS[lang][key].options.find((o) => o.value === text || o.label.toLowerCase() === text.toLowerCase());
  if (byLabel) return byLabel.value;
  if (DONT_KNOW_RE.test(text)) return UNKNOWN;
  if (key === "avgCheck") return checkBucket(text) ?? UNKNOWN;
  const hit = FREE[key].find(([re]) => re.test(text))?.[1];
  // Концепция — единственный вопрос «своими словами»: не совпало с кнопкой — короткая выжимка, не весь ответ.
  if (!hit && key === "concept") return text.replace(/\s+/g, " ").slice(0, 40) || UNKNOWN;
  return hit ?? UNKNOWN;
}

/** Все пики из текста: «вечером и в выходные» → evening,weekend (порядок кнопок). */
function allPeaks(text: string): string[] {
  const order = QS.ru.peak.options.map((o) => o.value);
  return FREE.peak.filter(([re]) => re.test(text)).map(([, v]) => v).sort((a, b) => order.indexOf(a) - order.indexOf(b));
}
/** Клиент, названный попутно: только однозначные слова («район», «дом», «работа» в чужом ответе — не клиент). */
const AUDIENCE_STRICT: [RegExp, string][] = [
  [/студент|школьн|молодёж|молодеж|talaba|student/i, "students"], [/офис|ofis|office/i, "office"], [/сем[ьеи]|с\s+детьми|oila|bolali|famil|kids/i, "families"],
  [/жител|aholi|mahalla|residents/i, "residents"], [/машин|водител|проезж|mashina|haydovchi/i, "drivers"],
];
/** Средний чек назван явно: «средний чек 80 тысяч», «чек 50k», «o'rtacha chek 40 ming». */
const CHECK_RE = /чек|chek|check|average\s+(?:spend|bill)/i;

/**
 * Поля профиля из любого ответа, а не только из того, о котором спрашивали: «премиум аптека, средний чек 80 тысяч сум»
 * закрывает концепцию и чек, «семьи с детьми, пик вечером и в выходные» — клиента и оба пика (QA 20.12, M1).
 * Свои ответы уже есть — не перетираем. Этап (stage) — только на свой вопрос: «два», «три» слишком часто встречаются в тексте.
 */
export function profileFromText(text: string, current: BusinessProfileSlots = {}): BusinessProfileSlots {
  const out: BusinessProfileSlots = {};
  const open = (k: ProfileKey) => !current[k] || current[k] === UNKNOWN;
  if (open("concept")) {
    const c = FREE.concept.find(([re]) => re.test(text))?.[1];
    if (c && c !== "own") out.concept = c;
  }
  if (open("avgCheck") && CHECK_RE.test(text)) {
    const b = checkBucket(text.slice(text.search(CHECK_RE)));
    if (b) out.avgCheck = b;
  }
  if (open("audience")) {
    const a = AUDIENCE_STRICT.find(([re]) => re.test(text))?.[1];
    if (a) out.audience = a;
  }
  if (open("peak")) {
    const peaks = allPeaks(text);
    if (peaks.length) out.peak = peaks.join(",");
  }
  return out;
}

/** Ответ на вопрос профиля: кнопка — value; свободный текст — к значению кнопки, плюс другие поля, если их назвали. */
export function applyProfileAnswer(slots: Slots, key: string, value: string, lang: Lang = "ru"): Slots {
  if (!(PROFILE_KEYS as readonly string[]).includes(key)) return slots;
  const text = normApostrophes(value);
  const byButton = QS[lang][key as ProfileKey].options.some((o) => o.value === text.trim());
  let own = profileValue(key as ProfileKey, text, lang);
  if (key === "peak" && !byButton) {
    const peaks = allPeaks(text);
    if (peaks.length) own = peaks.join(",");
  }
  const extra = byButton ? {} : profileFromText(text, slots.profile);
  return { ...slots, profile: { ...slots.profile, ...extra, [key]: own } };
}

const labelOf = (lang: Lang, key: ProfileKey, value: string) =>
  value.split(",").map((v) => QS[lang][key].options.find((o) => o.value === v)?.label ?? v).join(", ");

/** Карточка профиля (docs/11 §4). Нет ответа на необязательный вопрос — не выдумываем, просто не показываем. */
export function businessProfileCard(id: string, slots: Slots, lang: Lang, where: string, placeId?: string): Card {
  const p = slots.profile ?? {};
  const d = T[lang];
  const facts = PROFILE_KEYS.filter((k) => p[k] && p[k] !== UNKNOWN).map((k) => ({ key: k, label: QS[lang][k].label, value: labelOf(lang, k, p[k]!) }));
  // Пик не спросили — выводим из формата и помечаем «предположение».
  const known = peaksOf(p);
  const peakList = known.length ? known : slots.format && CLUSTER_FORMATS.has(slots.format) ? ["morning"] : [];
  if (!known.length && peakList.length) facts.push({ key: "peak", label: QS[lang].peak.label, value: labelOf(lang, "peak", peakList.join(",")), assumed: true } as never);
  const aud = p.audience && p.audience !== UNKNOWN ? labelOf(lang, "audience", p.audience) : d.formats[slots.format ?? "other"]!;
  const win = peakList.map((x) => d.peakWin[x] ?? x).join(lang === "uz" ? " va " : lang === "en" ? " and " : " и ");
  const checks: string[] = [];
  if (win) checks.push((d.checks.peak as (w: string) => string)(win));
  const audCheck = p.audience ? d.checks[p.audience] : undefined;
  if (typeof audCheck === "string") checks.push(audCheck);
  if (slots.format && CLUSTER_FORMATS.has(slots.format)) checks.push(d.checks.cluster as string);
  const actions: CardAction[] = [
    { kind: "edit_field", payload: { key: "profile" } },
    ...(placeId ? [{ kind: "offer_measure" as const, payload: { placeId, profile: true } }] : []),
  ];
  const profile: BusinessProfile = {
    title: d.titleIn(d.formats[slots.format ?? "other"]!, where),
    facts, audienceHint: d.hint(aud, win || "—"), whatCameraChecks: checks.slice(0, 3), actions,
  };
  return { type: "business_profile", id, profile };
}

export type Offer = { options: MeasureOption[]; recommendedId: TariffId; reason: string; usdRate: number; usdRateAsOf: string; priceUsd: number };

/** Почему этот тариф — по тому правилу, которое сработало: неделя из-за формата не говорит «ваш пик — вечер», если пик утро. */
export function reasonFor(id: TariffId, p: BusinessProfileSlots, lang: Lang): string {
  if (id === "w1" && !peaksOf(p).some((x) => x === "evening" || x === "weekend")) return T[lang].reason.w1cluster;
  return T[lang].reason[id];
}

/** offer_measurement: тарифы из pricing + рекомендация по правилу. Курс — константа с датой (демо). */
export function offerMeasurement(slots: Slots, lang: Lang): Offer {
  const recommendedId = recommendTariff(slots.profile ?? {}, slots.format);
  const options = salesOptions(lang, { extra: recommendedId === "f3" || recommendedId === "chain", recommendedId });
  const rec = options.find((o) => o.id === recommendedId)!;
  return { options, recommendedId, reason: reasonFor(recommendedId, slots.profile ?? {}, lang), usdRate: USD_RATE_UZS, usdRateAsOf: USD_RATE_AS_OF, priceUsd: Math.round(rec.priceUzs! / USD_RATE_UZS) };
}

/** Строки «почему вам именно это» из профиля — шаблон; Sonnet может переписать (числа проверяются). */
export function templatePitch(slots: Slots, offer: Offer, lang: Lang, placeTitle?: string): string[] {
  const out = [offer.reason + "."];
  const p = slots.profile ?? {};
  const peaks = peaksOf(p);
  const win = peaks.length ? peaks.map((x) => T[lang].peakWin[x] ?? x).join(lang === "uz" ? " va " : lang === "en" ? " and " : " и ") : undefined;
  if (win) out.push((T[lang].checks.peak as (w: string) => string)(win) + ".");
  if (placeTitle) out.push(T[lang].pitchPlace(placeTitle));
  return out.slice(0, 3);
}

/** Текст КП без модели: рекомендация + почему не меньше 3 дней. */
export function templateOfferText(offer: Offer, lang: Lang): string {
  const rec = offer.options.find((o) => o.id === offer.recommendedId)!;
  return `${T[lang].recommend(rec.label, fmt(rec.priceUzs!))} ${T[lang].minDays}`;
}

export const offerCard = (id: string, placeId: string, offer: Offer, pitch: string[]): Card => ({
  type: "measure_offer", id, placeId, options: offer.options, ...(pitch.length ? { pitch } : {}),
});

/** Продление (docs/11 §6, строка 1): 3 дня, выходных нет, а пик в выходные или формат кластерный. Один раз на замер. */
export function shouldOfferExtension(m: { days: number; hourly: { weekend: (number | null)[] } }, slots: Slots): boolean {
  const noWeekend = m.hourly.weekend.every((v) => v === null);
  const peaks = peaksOf(slots.profile);
  const needsWeekend = peaks.includes("weekend") || peaks.includes("evening") || (!!slots.format && CLUSTER_FORMATS.has(slots.format));
  return m.days === 3 && noWeekend && needsWeekend;
}

export function extensionCard(id: string, placeId: string, measurementId: string, lang: Lang): Card {
  const [base] = salesOptions(lang);
  const option: MeasureOption = {
    id: "ext7", days: 7, label: T[lang].extLabel, gives: T[lang].extGives, priceUzs: EXTEND_3_TO_7_UZS, recommended: true,
    price: { ...base!.price, value: EXTEND_3_TO_7_UZS },
  };
  return { type: "measure_offer", id, placeId, measurementId, options: [option] };
}
export const extensionText = (lang: Lang, peak: string) => T[lang].extText(peak);
export const extensionDoneText = (lang: Lang) => T[lang].extDone;

/**
 * «профиль бизнеса», «зачем камера» — сразу в профиль или КП. Вопрос о цене («сколько стоит замер») сюда не идёт:
 * на него отвечают ценами тарифов, а не вопросом профиля (QA 20.12).
 */
export const SALES_INTENT = /профил[ьяе]\s+бизнес|зачем\s+(нужна\s+)?камер|biznes\s+profil|business\s+profile|why\s+(?:do\s+i\s+need\s+)?(?:a\s+|the\s+)?camera/i;

export type { Question };

/** Ответ текстом на «соберу профиль?»: «да», «давайте» / «потом», «нет». */
/**
 * Только голое «да» / «нет»: «нет, у меня свой адрес: …» или «лучше подберите в Юнусабаде» — не ответ на предложение,
 * а новый запрос, его ведёт обычный ход (QA 20.12, C1). Допускаются вежливые хвосты: «нет, спасибо», «да, давайте».
 */
const POLITE = "(?:[\\s,.!)]*(?:спасибо|пожалуйста|давайте|давай|можно|конечно|пока|rahmat|iltimos|mayli|please|thanks|thank\\s+you))*";
export const OFFER_YES_RE = new RegExp(`^\\s*(?:да|давайте|давай|ага|ок|окей|хорошо|конечно|собери|соберите|ha|xa|mayli|albatta|yaxshi|ok|okay|yes|yep|sure|let's(?:\\s+do\\s+it)?|go\\s+ahead)${POLITE}[\\s.!)]*$`, "iu");
export const OFFER_LATER_RE = new RegExp(`^\\s*(?:нет|неа|потом|позже|не\\s+надо|не\\s+нужно|не\\s+сейчас|keyin|keyinroq|yo'q|kerak\\s+emas|hozir\\s+emas|no|nope|later|not\\s+now)${POLITE}[\\s.!)]*$`, "iu");
