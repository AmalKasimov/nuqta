// Тексты интервью (docs/09): вопросы и чипсы по слотам, ru/uz. Данные, не логика.
import type { Lang } from "@nuqta/contracts";

type Chip = { label: string; value: string };
type Q = { text: string; options: Chip[] };
type Dict = {
  format: Q; formatOther: string; area: Q; address: Q; addressRetry: string; addressFound: string; addressPick: string; rentBudget: Q; sqm: Q; hours: Q;
  areaM2: Q; freeFrom: { text: string; now: string; nextMonth: string; in3Months: string };
  startDate: { text: string; short: string; tomorrow: string; dayAfter: string; monday: string };
  simulate: { text: string; button: string };
  showResults: string;
  skip: string;
};

export const INTERVIEW: Record<Lang, Dict> = {
  ru: {
    format: { text: "Какой бизнес открываете?", options: [
      { label: "Кофейня", value: "coffee" }, { label: "Фастфуд", value: "lavash" }, { label: "Минимаркет", value: "minimarket" },
      { label: "Аптека", value: "pharmacy" }, { label: "Другое", value: "other" },
    ] },
    formatOther: "Пока считаем кофейни, фастфуд, минимаркеты и аптеки. Какой из них ближе?",
    area: { text: "Где ищете?", options: [
      { label: "Чиланзар", value: "Chilonzor" }, { label: "Юнусабад", value: "Yunusobod" }, { label: "Мирзо-Улугбек", value: "Mirzo Ulugbek" },
      { label: "Не знаю, подберите", value: "any" },
    ] },
    address: { text: "Какой адрес?", options: [{ label: "Адреса нет, подберите", value: "pick" }] },
    addressRetry: "Не нашёл этот адрес на карте. Напишите улицу и дом или ориентир рядом.",
    addressFound: "Нашёл на карте: {place}. Если не то — напишите адрес точнее.",
    addressPick: "Нашёл несколько похожих адресов. Какой ваш?",
    rentBudget: { text: "Сколько готовы платить за аренду в месяц?", options: [
      { label: "до $500", value: "0-500" }, { label: "$500–800", value: "500-800" }, { label: "$800–1 200", value: "800-1200" }, { label: "больше", value: "1200-" },
    ] },
    sqm: { text: "Какая нужна площадь?", options: [
      { label: "до 30 м²", value: "0-30" }, { label: "30–60 м²", value: "30-60" }, { label: "60–100 м²", value: "60-100" },
    ] },
    hours: { text: "Когда основная работа?", options: [
      { label: "Утро", value: "morning" }, { label: "День", value: "day" }, { label: "Вечер", value: "evening" }, { label: "Круглосуточно", value: "24h" },
    ] },
    areaM2: { text: "Какая площадь помещения?", options: [{ label: "30 м²", value: "30" }, { label: "50 м²", value: "50" }, { label: "80 м²", value: "80" }] },
    freeFrom: { text: "С какого числа свободно?", now: "Уже свободно", nextMonth: "С 1-го числа", in3Months: "Через 3 месяца" },
    startDate: { text: "Когда начать замер?", short: "Когда начать?", tomorrow: "Завтра", dayAfter: "Послезавтра", monday: "С понедельника" },
    simulate: { text: "Замер заказан. Показать, как будет выглядеть результат?", button: "Перемотать до результата (демо)" },
    showResults: "Хватит, покажи",
    skip: "Не знаю",
  },
  uz: {
    format: { text: "Qanday biznes ochyapsiz?", options: [
      { label: "Qahvaxona", value: "coffee" }, { label: "Fastfud", value: "lavash" }, { label: "Minimarket", value: "minimarket" },
      { label: "Dorixona", value: "pharmacy" }, { label: "Boshqa", value: "other" },
    ] },
    formatOther: "Hozircha qahvaxona, fastfud, minimarket va dorixonalarni hisoblaymiz. Qaysi biri yaqinroq?",
    area: { text: "Qayerdan qidiryapsiz?", options: [
      { label: "Chilonzor", value: "Chilonzor" }, { label: "Yunusobod", value: "Yunusobod" }, { label: "Mirzo Ulug'bek", value: "Mirzo Ulugbek" },
      { label: "Bilmayman, tanlab bering", value: "any" },
    ] },
    address: { text: "Manzil qanday?", options: [{ label: "Manzil yo'q, tanlab bering", value: "pick" }] },
    addressRetry: "Bu manzilni xaritada topa olmadim. Ko'cha va uy raqamini yoki yaqindagi mo'ljalni yozing.",
    addressFound: "Xaritada topdim: {place}. Agar bu emas bo'lsa — manzilni aniqroq yozing.",
    addressPick: "Bir nechta o'xshash manzil topdim. Qaysi biri sizniki?",
    rentBudget: { text: "Oyiga ijaraga qancha to'lashga tayyorsiz?", options: [
      { label: "$500 gacha", value: "0-500" }, { label: "$500–800", value: "500-800" }, { label: "$800–1 200", value: "800-1200" }, { label: "ko'proq", value: "1200-" },
    ] },
    sqm: { text: "Qancha maydon kerak?", options: [
      { label: "30 m² gacha", value: "0-30" }, { label: "30–60 m²", value: "30-60" }, { label: "60–100 m²", value: "60-100" },
    ] },
    hours: { text: "Asosiy ish qachon?", options: [
      { label: "Ertalab", value: "morning" }, { label: "Kunduzi", value: "day" }, { label: "Kechqurun", value: "evening" }, { label: "Kecha-kunduz", value: "24h" },
    ] },
    areaM2: { text: "Xona maydoni qancha?", options: [{ label: "30 m²", value: "30" }, { label: "50 m²", value: "50" }, { label: "80 m²", value: "80" }] },
    freeFrom: { text: "Qaysi sanadan bo'sh?", now: "Hozir bo'sh", nextMonth: "Oyning 1-sanasidan", in3Months: "3 oydan keyin" },
    startDate: { text: "O'lchovni qachon boshlaymiz?", short: "Qachon boshlaymiz?", tomorrow: "Ertaga", dayAfter: "Indinga", monday: "Dushanbadan" },
    simulate: { text: "O'lchov buyurtma qilindi. Natija qanday ko'rinishini ko'rsataymi?", button: "Natijagacha o'tkazish (demo)" },
    showResults: "Yetarli, ko'rsat",
    skip: "Bilmayman",
  },
};

/** Слова для определения режима и слотов из свободного текста. */
export const MODE_WORDS = {
  landlord: /сда[юё]|сдать|арендодател|паспорт точки|моё помещение|мое помещение|ijaraga beraman|ijaraga ber/i,
  address: /мой адрес|по адресу|на улиц|ул\.|улица|дом \d|mening manzil|ko'chasi/i,
};
export const FORMAT_EXTRA: { re: RegExp; value: string }[] = [
  { re: /фаст[\s-]?фуд|fast[\s-]?food|fastfud|шаурм|донер|бургер/i, value: "lavash" },
  { re: /салон|барбер|парикмах|маникюр|saloni|sartarosh/i, value: "other" },
  // Форматы, которые мы не считаем: честно говорим об этом, а не подставляем кофейню.
  { re: /ресторан|restoran|restaurant|столов|чайхан|choyxona|oshxona/i, value: "other" },
];
export const SQM_RE = /(\d{2,4})\s*(?:м²|м2|кв\.?\s*м|квадрат|m²|m2|kv)/i;
export const HOURS_WORDS: { re: RegExp; value: "morning" | "day" | "evening" | "24h" }[] = [
  { re: /круглосуточ|24\/7|kecha-kunduz/i, value: "24h" },
  { re: /утр|ertalab/i, value: "morning" },
  { re: /вечер|kechqurun/i, value: "evening" },
  { re: /днём|днем|обед|kunduzi/i, value: "day" },
];
export const ANY_AREA_RE = /не знаю|подбер|любой район|где угодно|bilmayman|farqi yo'q/i;
