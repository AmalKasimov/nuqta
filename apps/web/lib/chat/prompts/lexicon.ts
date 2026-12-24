// Словарь разбора запроса и сценарных намерений (ru/uz/en). Это данные, не логика.
import type { Format, Lang } from "@nuqta/contracts";

export const FORMAT_WORDS: Record<Format, RegExp> = {
  coffee: /кофе|coffee|qahva|kofe/i,
  lavash: /лаваш|lavash|fast[\s-]?food/i,
  pharmacy: /аптек|pharm|dorixon/i,
  minimarket: /магазин у дома|минимаркет|продукт|minimarket|do'kon|mini[\s-]?market|grocery|convenience store/i,
};

/** Канонические названия районов как в данных (латиница) + варианты написания. */
export const DISTRICTS: { name: string; re: RegExp }[] = [
  { name: "Chilonzor", re: /чиланзар|чилонзор|chilonzor|chilanzar/i },
  { name: "Yunusobod", re: /юнусабад|юнусобод|yunusobod|yunusabad/i },
  { name: "Mirzo Ulugbek", re: /мирзо[\s-]*улугбек|mirzo[\s-]*ulug/i },
  { name: "Yakkasaroy", re: /яккасарай|yakkasaro?y|yakkasaray/i },
  { name: "Shayhontohur", re: /шайхантахур|шайхонтохур|shayxontohur|shayhontohur|sha[iy]khantakhur/i },
  { name: "Mirobod", re: /миробад|mirobod|mirabad/i },
  { name: "Olmazor", re: /алмазар|олмазор|olmazor|almazar/i },
  { name: "Sergeli", re: /сергели|sergeli/i },
  { name: "Yashnobod", re: /яшнабад|яшнобод|yashnobod|yashnabad/i },
  { name: "Uchtepa", re: /учтепа|uchtepa/i },
  { name: "Bektemir", re: /бектемир|bektemir/i },
  { name: "Yangihayot", re: /янгихаёт|янгиҳаёт|yangihayot/i },
];

/** «рядом с X», «около X», «у X»: захват названия места. */
export const NEAR_RE = /(?<![\p{L}])(?:рядом с|около|возле|у|near(?: the)?|next to|close to)\s+([^,.;$\d]{3,60})/iu;

export const MONEY_RE = /(?:\$\s?(\d{1,3}(?:[\s ,]\d{3})+|\d+)\s*(k|к|тыс)?|(\d{1,3}(?:[\s ,]\d{3})+|\d+)\s*(k|к|тыс\.?)?\s*(?:\$|usd|долл|dollar))/gi;
export const RENT_WORDS = /аренд|rent|ijara/i;
export const TAKEAWAY_RE = /с собой|take[\s-]?away|to[\s-]go|olib ketish/i;
export const DINE_IN_RE = /посадк|зал|dine|o'tirish/i;
export const HOURS_RE = /круглосуточ|24\/7|(?:с|от)\s*(\d{1,2})(?::\d{2})?\s*(?:до|-|–)\s*(\d{1,2})/i;
export const ROUND_CLOCK = /круглосуточ|24\/7/i;

export const FIELD_LABELS: Record<string, Record<Lang, string>> = {
  format: { ru: "Формат", uz: "Format", en: "Format" },
  districts: { ru: "Район", uz: "Tuman", en: "District" },
  budget_usd: { ru: "Бюджет, $", uz: "Byudjet, $", en: "Budget, $" },
  rent_max_usd: { ru: "Аренда до, $", uz: "Ijara, $ gacha", en: "Rent up to, $" },
};

// Намерения для демо-сценария по тексту.
export const INTENT = {
  place: /evos|эвос|адрес|первый|подробн|расскажи|place|address|details|tell me/i,
  measure: /замер|камер|поток|measure|camera|foot traffic/i,
  passport: /паспорт|passport|pasport/i,
  order: /закаж|заказать|неделю|7 дней|order|week/i,
  /** Вопросы про замер в чате места: поток, люди, выходные, пик, машины. */
  flow: /выходн|будн|пик|люд|машин|час|oqim|odam|dam olish|mashina|weekend|weekday|peak|people|traffic|cars?\b|hour/i,
  weekendOrPeak: /выходн|суббот|воскрес|пик|час пик|dam olish|shanba|yakshanba|gavjum|weekend|saturday|sunday|peak|busiest/i,
};

/** «первый», «второй», «№3», «3-й», «birinchi»… → индекс в шорт-листе (0 — по умолчанию). */
const ORDINALS = [/перв|birinchi|\bfirst\b/i, /втор|ikkinchi|\bsecond\b/i, /трет|uchinchi|\bthird\b/i, /четв|to'rtinchi|\bfourth\b/i];
export function ordinalIndex(text: string): number {
  const digit = /(?:^|\s)(?:№\s*)?([1-4])(?:\s|$|-?(?:й|ой|ый|chi))/i.exec(text)?.[1];
  if (digit) return Number(digit) - 1;
  const i = ORDINALS.findIndex((re) => re.test(text));
  return i < 0 ? 0 : i;
}

/** Числа словами для проверки слотов Haiku (ru/uz, основы: «семьсот», «семисот», «yetti yuz»). */
export const NUMBER_WORDS: [RegExp, number][] = [
  [/девят?ьсот|девятисот/, 900], [/восемьсот|восьмисот/, 800], [/семьсот|семисот/, 700], [/шестьсот|шестисот/, 600],
  [/пятьсот|пятисот/, 500], [/четыреста|четырехсот|четырёхсот/, 400], [/триста|трехсот|трёхсот/, 300], [/двести|двухсот/, 200],
  [/(^|\s)ст[оа](\s|$)/, 100], [/полтор|полутор/, 1.5], [/(^|\s)тысяч[уи]?(\s|$)/, 1000],
  [/sakkiz yuz/, 800], [/yetti yuz/, 700], [/olti yuz/, 600], [/besh yuz/, 500], [/to'rt yuz/, 400], [/uch yuz/, 300], [/ikki yuz/, 200], [/(^|\s)yuz(\s|$)/, 100], [/(^|\s)ming(\s|$)/, 1000],
];
/** Множители после числа: 2к, 2 тыс, 2k, 2 ming. */
export const THOUSAND_SUFFIX = /(\d+(?:[.,]\d+)?)\s*(?:к|k|тыс|тысяч|ming)(?![\p{L}])/giu;

/** Район для текста бота на языке чата (в данных — латиница). */
export const DISTRICT_LABEL: Record<Lang, Record<string, string>> = {
  ru: {
    Chilonzor: "Чиланзарский район", Yunusobod: "Юнусабадский район", "Mirzo Ulugbek": "Мирзо-Улугбекский район", Yakkasaroy: "Яккасарайский район",
    Shayhontohur: "Шайхантахурский район", Mirobod: "Мирабадский район", Olmazor: "Алмазарский район", Sergeli: "Сергелийский район",
    Yashnobod: "Яшнабадский район", Uchtepa: "Учтепинский район", Bektemir: "Бектемирский район", Yangihayot: "Янгихаётский район",
  },
  uz: {
    Chilonzor: "Chilonzor tumani", Yunusobod: "Yunusobod tumani", "Mirzo Ulugbek": "Mirzo Ulug'bek tumani", Yakkasaroy: "Yakkasaroy tumani",
    Shayhontohur: "Shayxontohur tumani", Mirobod: "Mirobod tumani", Olmazor: "Olmazor tumani", Sergeli: "Sergeli tumani",
    Yashnobod: "Yashnobod tumani", Uchtepa: "Uchtepa tumani", Bektemir: "Bektemir tumani", Yangihayot: "Yangihayot tumani",
  },
  en: {
    Chilonzor: "Chilanzar District", Yunusobod: "Yunusabad District", "Mirzo Ulugbek": "Mirzo Ulugbek District", Yakkasaroy: "Yakkasaray District",
    Shayhontohur: "Shaykhantakhur District", Mirobod: "Mirabad District", Olmazor: "Almazar District", Sergeli: "Sergeli District",
    Yashnobod: "Yashnabad District", Uchtepa: "Uchtepa District", Bektemir: "Bektemir District", Yangihayot: "Yangihayot District",
  },
};

/** «а теперь подберите места в Юнусабаде», «найдите место», «joy tanlab bering» — человек хочет подбор, а не свой адрес. */
export const PICK_INTENT_RE = /подбер|подобрать|подобрал|найди\p{L}*\s+(?:мне\s+)?(?:мест|точк|помещени)|поищ\p{L}*\s+(?:мне\s+)?(?:мест|точк)|joy\s+(?:tanlab|top)|tanlab\s+ber|joy\s+qidir|(?:find|pick|suggest|choose)\s+(?:me\s+)?(?:a\s+|the\s+|some\s+)?(?:best\s+)?(?:places?|spots?|locations?)/iu;
/** «можно перенести замер на 26 декабря?», «сдвинуть замер» — перенос даты замера. */
export const RESCHEDULE_RE = /перенес|перенест|перенос|сдвин|сдвиг|другую\s+дату|другой\s+день|ko'chir|boshqa\s+sana|reschedul|postpone|another\s+(?:date|day)|change\s+the\s+date/iu;
/** «сколько стоит замер», «цена замера», «o'lchov narxi». */
export const PRICE_RE = /сколько\s+стоит|стоимост|цен[аыу]|прайс|тариф|почём|почем|narx|qancha\s+turadi|necha\s+pul|how\s+much\s+(?:is|does|do|for)|price|cost/iu;
/** «продлевать?», «продлить замер», «uzaytirish». */
export const EXTEND_RE = /продл|uzayt|extend/iu;
/** «замер на 1 день», «на один день», «на сутки». */
export const ONE_DAY_RE = /(?:^|[^\d])(?:1|один|одн\p{L}*)\s*(?:день|дня|сутк\p{L}*)|на\s+сутки|на\s+день|bir\s+kun|1\s+kun|(?:^|\D)(?:1|one|single)[\s-]day/iu;
/** Другие города Узбекистана: считаем только Ташкент. «ТЦ Самарканд Дарвоза» — ориентир в Ташкенте, не город. */
export const OTHER_CITY_RE = /самарканд(?!\p{L}*\s+дарв[оа]з)|samar[qk]and(?!\s+darv)|бухар|buxoro|bukhara|андижан|andijon|наманган|namangan|ферган|farg'on|fergana|нукус|nukus|карши|qarshi|термез|termiz|ургенч|urganch|навои|navoiy?|джизак|jizzax|гулистан|guliston|коканд|qo'qon/iu;
/** Слово-город — часть адреса в Ташкенте: «ул. Навои 30», «Навои 30», «Farg'ona yo'li 5», «Бухарская улица». «в Навои» — город. */
const STREET_WORD = "ул\\.?|улиц\\p{L}*|проспект\\p{L}*|пр-т|переул\\p{L}*|пер\\.|ko'cha\\p{L}*|кўча\\p{L}*|yo'li|shoh|street|avenue";
const STREET_LEFT_RE = new RegExp(`(?:^|[\\s,])(?:${STREET_WORD})\\s*(?:алишер\\p{L}*\\s+|alisher\\s+)?$`, "iu");
const STREET_RIGHT_RE = new RegExp(`^\\p{L}*[\\s,-]*(?:(?:${STREET_WORD})(?![\\p{L}])|\\d{1,3}\\s?[а-гa-d]?(?=$|[,;?!]|\\.(?!\\d)))`, "iu");
const IN_CITY_RE = /(?:^|\s)(?:в|во|из|in|from|г\.?|город\p{L}*)\s*$/iu;
/** Человек спрашивает про другой город (а не про ташкентскую улицу с таким именем). */
export function otherCity(text: string): boolean {
  for (const m of text.matchAll(new RegExp(OTHER_CITY_RE.source, "giu"))) {
    const before = text.slice(0, m.index), after = text.slice(m.index + m[0].length);
    if (IN_CITY_RE.test(before)) return true;
    if (!STREET_LEFT_RE.test(before) && !STREET_RIGHT_RE.test(after)) return true;
  }
  return false;
}
/** Часы, о которых спрашивают в чате места: окно почасового ряда (07:00 = индекс 0). */
export const HOUR_WINDOWS: { re: RegExp; from: number; to: number; ru: string; uz: string; en: string }[] = [
  { re: /обед|tushlik|lunch/iu, from: 12, to: 14, ru: "в обед (12:00–14:00)", uz: "tushlikda (12:00–14:00)", en: "at lunch (12:00–14:00)" },
  { re: /утр|ertalab|morning/iu, from: 7, to: 11, ru: "утром (07:00–11:00)", uz: "ertalab (07:00–11:00)", en: "in the morning (07:00–11:00)" },
  { re: /вечер|kechqurun|kechki|evening/iu, from: 18, to: 21, ru: "вечером (18:00–21:00)", uz: "kechqurun (18:00–21:00)", en: "in the evening (18:00–21:00)" },
];
