// Словарь разбора запроса и сценарных намерений (ru/uz/en). Это данные, не логика.
import type { Format } from "@nuqta/contracts";

export const FORMAT_WORDS: Record<Format, RegExp> = {
  coffee: /кофе|coffee|qahva|kofe/i,
  lavash: /лаваш|lavash/i,
  pharmacy: /аптек|pharm|dorixon/i,
  minimarket: /магазин у дома|минимаркет|продукт|minimarket|do'kon/i,
};

/** Канонические названия районов как в данных (латиница) + варианты написания. */
export const DISTRICTS: { name: string; re: RegExp }[] = [
  { name: "Chilonzor", re: /чиланзар|чилонзор|chilonzor|chilanzar/i },
  { name: "Yunusobod", re: /юнусабад|юнусобод|yunusobod|yunusabad/i },
  { name: "Mirzo Ulugbek", re: /мирзо[\s-]*улугбек|mirzo[\s-]*ulug/i },
  { name: "Yakkasaroy", re: /яккасарай|yakkasaroy/i },
  { name: "Shayhontohur", re: /шайхантахур|шайхонтохур|shayxontohur|shayhontohur|shaykhantakhur/i },
  { name: "Mirobod", re: /миробад|mirobod|mirabad/i },
  { name: "Olmazor", re: /алмазар|олмазор|olmazor|almazar/i },
  { name: "Sergeli", re: /сергели|sergeli/i },
  { name: "Yashnobod", re: /яшнабад|яшнобод|yashnobod|yashnabad/i },
  { name: "Uchtepa", re: /учтепа|uchtepa/i },
  { name: "Bektemir", re: /бектемир|bektemir/i },
  { name: "Yangihayot", re: /янгихаёт|янгиҳаёт|yangihayot/i },
];

/** «рядом с X», «около X», «у X»: захват названия места. */
export const NEAR_RE = /(?<![\p{L}])(?:рядом с|около|возле|у)\s+([^,.;$\d]{3,60})/iu;

export const MONEY_RE = /(?:\$\s?(\d{1,3}(?:[\s ]\d{3})+|\d+)\s*(k|к|тыс)?|(\d{1,3}(?:[\s ]\d{3})+|\d+)\s*(k|к|тыс\.?)?\s*(?:\$|usd|долл))/gi;
export const RENT_WORDS = /аренд|rent|ijara/i;
export const TAKEAWAY_RE = /с собой|takeaway|olib ketish/i;
export const DINE_IN_RE = /посадк|зал|dine|o'tirish/i;
export const HOURS_RE = /круглосуточ|24\/7|(?:с|от)\s*(\d{1,2})(?::\d{2})?\s*(?:до|-|–)\s*(\d{1,2})/i;
export const ROUND_CLOCK = /круглосуточ|24\/7/i;

export const FIELD_LABELS: Record<string, { ru: string; uz: string }> = {
  format: { ru: "Формат", uz: "Format" },
  districts: { ru: "Район", uz: "Tuman" },
  budget_usd: { ru: "Бюджет, $", uz: "Byudjet, $" },
  rent_max_usd: { ru: "Аренда до, $", uz: "Ijara, $ gacha" },
};

// Намерения для демо-сценария по тексту.
export const INTENT = {
  place: /evos|эвос|адрес|первый|подробн|расскажи|place/i,
  measure: /замер|камер|поток|measure/i,
  passport: /паспорт|passport|pasport/i,
  order: /закаж|заказать|неделю|7 дней|order/i,
  /** Вопросы про замер в чате места: поток, люди, выходные, пик, машины. */
  flow: /выходн|будн|пик|люд|машин|час|oqim|odam|dam olish|mashina/i,
  weekendOrPeak: /выходн|суббот|воскрес|пик|час пик|dam olish|shanba|yakshanba|gavjum/i,
};

/** «первый», «второй», «№3», «3-й», «birinchi»… → индекс в шорт-листе (0 — по умолчанию). */
const ORDINALS = [/перв|birinchi/i, /втор|ikkinchi/i, /трет|uchinchi/i, /четв|to'rtinchi/i];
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
