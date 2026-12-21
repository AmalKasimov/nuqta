// Тексты карточек места на ru/uz. Данные, не логика: шаблоны собирает build.ts из чисел.
import type { ComponentKey, Format, Lang } from "@nuqta/contracts";

/** ru — короткое имя для заголовка, ruArea — полное для строки района (как в словаре фронта chat.district.*, QA 20.12, п. 9).
 * uz — с узбекским тутуком ʻ (oʻ, gʻ), как во фронте. */
export const DISTRICT_NAMES: Record<string, { ru: string; ruArea: string; uz: string }> = {
  Chilonzor: { ru: "Чиланзар", ruArea: "Чиланзарский р-н", uz: "Chilonzor" },
  Yunusobod: { ru: "Юнусабад", ruArea: "Юнусабадский р-н", uz: "Yunusobod" },
  "Mirzo Ulugbek": { ru: "Мирзо-Улугбек", ruArea: "Мирзо-Улугбекский р-н", uz: "Mirzo Ulugʻbek" },
  Yakkasaroy: { ru: "Яккасарай", ruArea: "Яккасарайский р-н", uz: "Yakkasaroy" },
  Shayhontohur: { ru: "Шайхантахур", ruArea: "Шайхантахурский р-н", uz: "Shayxontohur" },
  Mirobod: { ru: "Мирабад", ruArea: "Мирабадский р-н", uz: "Mirobod" },
  Olmazor: { ru: "Алмазар", ruArea: "Алмазарский р-н", uz: "Olmazor" },
  Sergeli: { ru: "Сергели", ruArea: "Сергелийский р-н", uz: "Sergeli" },
  Yashnobod: { ru: "Яшнабад", ruArea: "Яшнабадский р-н", uz: "Yashnobod" },
  Uchtepa: { ru: "Учтепа", ruArea: "Учтепинский р-н", uz: "Uchtepa" },
  Bektemir: { ru: "Бектемир", ruArea: "Бектемирский р-н", uz: "Bektemir" },
  Yangihayot: { ru: "Янгихаёт", ruArea: "Янгихаётский р-н", uz: "Yangihayot" },
  "Yangi Toshkent": { ru: "Янги Ташкент", ruArea: "Янги Ташкент", uz: "Yangi Toshkent" },
};
/** Английские названия районов: принятая латиница, а не узбекская орфография. */
const DISTRICT_EN: Record<string, string> = {
  Chilonzor: "Chilanzar", Yunusobod: "Yunusabad", "Mirzo Ulugbek": "Mirzo Ulugbek", Yakkasaroy: "Yakkasaray", Shayhontohur: "Shaykhantakhur", Mirobod: "Mirabad",
  Olmazor: "Almazar", Sergeli: "Sergeli", Yashnobod: "Yashnabad", Uchtepa: "Uchtepa", Bektemir: "Bektemir", Yangihayot: "Yangihayot", "Yangi Toshkent": "New Tashkent",
};
export const districtName = (d: string, lang: Lang) => (lang === "en" ? DISTRICT_EN[d] : DISTRICT_NAMES[d]?.[lang]) ?? d;
/** Строка района: «Чиланзарский р-н, Ташкент» / «Chilonzor tumani, Toshkent». */
export const areaLine = (d: string, lang: Lang) => PLACE_DICT[lang].areaLine(
  lang === "ru" ? (DISTRICT_NAMES[d]?.ruArea ?? d) : lang === "en" && d in DISTRICT_EN && d !== "Yangi Toshkent" ? `${districtName(d, lang)} District` : districtName(d, lang));

// ---------- Вид названий из данных (перенесено из apps/web/components/place/labels.ts, QA 20.12, п. 9) ----------

/** Узбекские oʻ/gʻ и тутук: ' ‘ ’ ` ʼ между буквами → ʻ. */
export function uzApostrophe(s: string): string {
  return s.replace(/(?<=\p{L})['‘’`ʼ](?=\p{L})/gu, "ʻ");
}

const CYR = /[А-Яа-яЁёЎўҚқҒғҲҳ]/u;
const LAT = /[A-Za-z]/;
const UZ_LATIN: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "ʼ", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
  ў: "oʻ", қ: "q", ғ: "gʻ", ҳ: "h",
};
/** Кириллица → узбекская латиница (официальная таблица 1995 г.): «Самарканд Зигир Ош» → «Samarkand Zigir Osh». «е» в начале слова и после гласной — «ye». */
export function toUzLatin(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    const lo = ch.toLowerCase();
    let t = UZ_LATIN[lo];
    if (t === undefined) { out += ch; continue; }
    const prev = s[i - 1]?.toLowerCase() ?? "";
    if (lo === "е" && (i === 0 || !/\p{L}/u.test(prev) || "аеёиоуэюяўы".includes(prev))) t = "ye";
    if (ch !== lo && t) {
      const nextUpper = s[i + 1] !== undefined && s[i + 1] !== s[i + 1]!.toLowerCase();
      t = nextUpper ? t.toUpperCase() : t[0]!.toUpperCase() + t.slice(1);
    }
    out += t;
  }
  return out;
}

const EN_LATIN: Record<string, string> = { ж: "zh", х: "kh", ъ: "", ў: "o", қ: "k", ғ: "g" };
/** Частые родовые слова в названиях точек: остальное — транслитом. */
const EN_WORDS: [RegExp, string][] = [
  [/частная клиника/giu, "private clinic"], [/стоматологическая клиника/giu, "dental clinic"], [/торговый центр/giu, "shopping centre"], [/бизнес[- ]центр/giu, "business centre"],
  [/(?<!\p{L})трц(?!\p{L})|(?<!\p{L})тц(?!\p{L})/giu, "mall"], [/(?<!\p{L})бц(?!\p{L})/giu, "business centre"], [/поликлиника/giu, "clinic"], [/клиника/giu, "clinic"], [/больница/giu, "hospital"],
  [/детский сад/giu, "kindergarten"], [/школа/giu, "school"], [/университет/giu, "university"], [/институт/giu, "institute"], [/колледж/giu, "college"], [/лицей/giu, "lyceum"],
  [/рынок|базар/giu, "market"], [/гостиница|отель/giu, "hotel"], [/банк/giu, "bank"], [/метро/giu, "metro"], [/вокзал/giu, "station"], [/аптека/giu, "pharmacy"], [/стоматология/giu, "dentistry"],
];
/** Кириллица → английское чтение: родовые слова переводим, имена транслитерируем. */
export function toEnglish(s: string): string {
  const words = EN_WORDS.reduce((x, [re, to]) => x.replace(re, to), s);
  const swapped = [...words].map((ch) => {
    const r = EN_LATIN[ch.toLowerCase()];
    return r === undefined ? ch : ch === ch.toLowerCase() || !r ? r : r[0]!.toUpperCase() + r.slice(1);
  }).join("");
  const out = toUzLatin(swapped).replace(/ʼ/g, "");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

/** Ориентир для заголовка на языке lang. Данные Overture дают одно название без вариантов по языкам, поэтому:
 * uz — скобки с кириллицей убираем («Turon Bank (ЦРУ)» → «Turon Bank»), остальную кириллицу — в латиницу, тутук ʻ;
 * ru — скобки с латиницей при русском названии убираем, русское название в именительном падеже — в кавычки «…» после «у». */
export function landmarkText(name: string, lang: Lang): string {
  const strip = (re: RegExp) => name.replace(/\s*\(([^)]*)\)/g, (m, inner: string) => (re.test(inner) ? "" : m)).replace(/\s{2,}/g, " ").trim();
  if (lang === "en") {
    const s = strip(CYR) || name;
    return CYR.test(s) ? toEnglish(s) : s;
  }
  if (lang === "uz") {
    const s = strip(CYR) || name;
    return uzApostrophe(CYR.test(s) ? toUzLatin(s) : s);
  }
  const s = CYR.test(name.replace(/\([^)]*\)/g, "")) ? strip(LAT) || name : name;
  // «у Частная клиника» → «у «Частная клиника»»; аббревиатуры и латиницу («ТЦ Integro», «EVOS») не трогаем.
  return /^[А-ЯЁ][а-яё]+(?:[ -]|$)/u.test(s) && !/[«»]/.test(s) ? `«${s}»` : s;
}

/** Склонение по числу: plural(5, ["конкурент", "конкурента", "конкурентов"]). */
export function pluralRu(n: number, forms: readonly [string, string, string]): string {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a > 10 && a < 20) return forms[2];
  if (b > 1 && b < 5) return forms[1];
  if (b === 1) return forms[0];
  return forms[2];
}

export type AnchorGroup = "office" | "study" | "medical" | "transit" | "mall" | "market" | "other";
/** Категория Overture → группа якоря (для подписей в карточке). */
export const ANCHOR_GROUP: Record<string, AnchorGroup> = {
  corporate_or_business_office: "office", b2b_office_and_professional_service: "office", government_office: "office",
  college_university: "study", specialty_school: "study", high_school: "study", middle_school: "study", elementary_school: "study", preschool: "study",
  hospital: "medical", health_care: "medical", specialized_health_care: "medical", dental_clinic: "medical", primary_care_or_general_clinic: "medical", pediatric_clinic: "medical",
  medical_service: "medical", walk_in_clinic: "medical", specialized_medical_facility: "medical", behavioral_or_mental_health_clinic: "medical", vision_or_eye_care_clinic: "medical",
  train_station: "transit", travel_and_transportation: "transit", shopping_mall: "mall", farmers_market: "market",
};

type Dict = {
  near: (district: string, landmark: string) => string;
  /** Ориентира в 500 м нет: «Янги Ташкент, 800 м от «IsKo»». */
  farFrom: (district: string, landmark: string, m: number) => string;
  quarter: (district: string) => string;
  /** Вторая строка адреса. */
  areaLine: (district: string) => string;
  formatNoun: Record<Format, string>;
  formatGen: Record<Format, string>;
  components: Record<ComponentKey, string>;
  /** Подпись компоненты competition у кластерных форматов (PATCH-01). */
  clusterComponent: string;
  sections: { people: string; nearby: string; demand: string; money: string; district: string; rent: string; sources: string };
  f: {
    residents: string; women: string; youth: string; buildings: string; apartments: string;
    food: string; competitors300: (f: Format) => string; competitors500: (f: Format) => string; cluster500: (f: Format) => string; atms: string; cameras: string;
    wage: string; districtPop: string; tradeGrowth: string; newMsb: string;
    rentMedian: string; rentListings: string; rentUnknown: string; rentListing: string; areaM2: string;
    /** Ставка, когда объявлений в 1 км мало: медиана района. */
    rentDistrict: string;
    competitorsRing: (f: Format, m: number) => string; anchorsTotal: string; anchorGroup: Record<AnchorGroup, string>;
    /** Взвешенное по расстоянию число соседей того же формата — сырое значение компоненты «кластер/конкуренты». */
    weightedNeighbours: (f: Format, cluster: boolean) => string;
  };
  /** Значение факта, когда официальной статистики нет (Yangi Toshkent). */
  noData: string;
  /** Подпись элемента списка якорей: «офис», «вуз», «клиника». */
  anchorKind: Record<AnchorGroup, string>;
  units: { people: string; pct: string; wage: string; usdMonth: string; m2: string; pcs: string };
  tags: {
    manyCompetitors: string; fewCompetitors: string; noCompetitors: string;
    aboveDistrict: string; belowDistrict: string; atDistrict: string; strongCluster: string; weakCluster: string;
    approxCoords: string;
    clusterWeak: (n: number) => string; clusterGood: string; clusterSaturated: string; shareDemand: string;
    /** Средняя полоса компоненты (31–69): кластер/конкуренты на уровне города. */
    clusterMid: (saturating: boolean) => string; rivalMid: string;
    /** Точек вокруг мало — про конкурентов судить нельзя (QA 20.12, п. 2). */
    thinData: string;
    demandStrong: (f: Format) => string; demandWeak: string;
    rentDistrictEstimate: string; fewListings: string;
  };
  verdict: { strong: (f: Format) => string; ok: (f: Format) => string; weak: (f: Format) => string; risky: (f: Format, n: number) => string; noData: string };
  reason: { top: (a: string, av: number, b: string, bv: number) => string; tie: (n: number, a: string, b: string) => string; tieDaytime: (n: number) => string; rentUnknown: string; rentEstimated: string };
  /** Сравнение ставки $/м² с рынком района (docs/12), за флагом rentBadge. */
  rentCmp: {
    districtMedian: (n: number) => string; cityMedian: (n: number) => string; near: (n: number) => string; unit: string;
    cheaper: (pct: number) => string; pricier: (pct: number) => string; atMarket: string; fewInDistrict: string;
  };
  sourceName: Record<string, string>;
  scoreLabel: string;
};

const RU: Dict = {
  near: (d, l) => `${d}, у ${l}`,
  farFrom: (d, l, m) => `${d}, ${m} м от ${l}`,
  quarter: (d) => `${d}, центр квартала`,
  areaLine: (d) => `${d}, Ташкент`,
  formatNoun: { coffee: "кофейня", lavash: "лаваш", pharmacy: "аптека", minimarket: "минимаркет" },
  formatGen: { coffee: "кофейни", lavash: "лавашной", pharmacy: "аптеки", minimarket: "минимаркета" },
  components: { resident: "Жители рядом", daytime: "Дневной поток", pyatak: "Общепит рядом", wealth: "Платёжеспособность", momentum: "Динамика района", competition: "Мало конкурентов" },
  clusterComponent: "Кластер похожих мест",
  sections: { people: "Люди рядом", nearby: "Что рядом", demand: "Кто приносит клиентов", money: "Деньги", district: "Район", rent: "Аренда", sources: "Источники" },
  f: {
    residents: "Жители в 500 м", women: "Женщины", youth: "Молодёжь 15–24", buildings: "Зданий в квартале 500 м", apartments: "Многоэтажек в квартале",
    food: "Общепит в 500 м",
    competitors300: (f) => `Конкуренты (${RU.formatNoun[f]}) в 300 м`, competitors500: (f) => `Конкуренты (${RU.formatNoun[f]}) в 500 м`, cluster500: (f) => `Похожие места (${RU.formatNoun[f]}) в 500 м`,
    atms: "Банкоматы в 500 м", cameras: "Камеры МВД в 500 м",
    wage: "Средняя зарплата МСБ в районе", districtPop: "Население района", tradeGrowth: "Рост торговых субъектов за год", newMsb: "Новые МСБ на 1000 жителей",
    rentMedian: "Медиана аренды в 1 км", rentListings: "Объявлений аренды в 1 км", rentUnknown: "Нет данных об аренде", rentListing: "Помещение в аренду", areaM2: "Площадь",
    rentDistrict: "Ставка аренды, медиана района",
    competitorsRing: (f, m) => `Конкуренты (${RU.formatNoun[f]}) до ${m} м, с соседними кварталами`,
    weightedNeighbours: (f, cluster) => `Индекс: ${cluster ? "похожие места" : "конкуренты"} (${RU.formatNoun[f]}) рядом с учётом расстояния, как в оценке`,
    anchorsTotal: "Мест, которые приводят клиентов, в 1 км",
    anchorGroup: { office: "Офисы и учреждения в 1 км", study: "Вузы, колледжи и школы в 1 км", medical: "Больницы и клиники в 1 км", transit: "Вокзалы и транспорт в 1 км", mall: "Торговые центры в 1 км", market: "Рынки в 1 км", other: "Банки, гостиницы, спорт в 1 км" },
  },
  noData: "нет данных",
  anchorKind: { office: "офис", study: "учёба", medical: "медицина", transit: "транспорт", mall: "ТЦ", market: "рынок", other: "рядом" },
  units: { people: "чел.", pct: "%", wage: "млн сум/мес", usdMonth: "$/мес", m2: "м²", pcs: "шт." },
  tags: {
    manyCompetitors: "много конкурентов", fewCompetitors: "мало конкурентов", noCompetitors: "конкурентов нет",
    aboveDistrict: "выше среднего по району", belowDistrict: "ниже среднего по району", atDistrict: "на уровне района",
    strongCluster: "много общепита рядом", weakCluster: "мало общепита рядом", approxCoords: "координаты объявлений приблизительные",
    clusterWeak: (n) => (n === 0 ? "соседей нет, кластера нет" : "мало, кластер слабый"), clusterGood: "есть кластер, люди идут сюда", clusterSaturated: "много, рынок насыщен", shareDemand: "много, делят спрос",
    clusterMid: (sat) => (sat ? "много, рынок близок к насыщению" : "кластер небольшой"), rivalMid: "конкурентов как в среднем по городу",
    thinData: "мало данных о конкурентах",
    demandStrong: (f) => `днём будут клиенты для ${RU.formatGen[f]}`, demandWeak: "днём мало поводов прийти",
    rentDistrictEstimate: "оценка по району", fewListings: "мало для медианы рядом",
  },
  verdict: {
    strong: (f) => `Сильное место для ${RU.formatGen[f]}`,
    ok: (f) => `Нормальное место для ${RU.formatGen[f]}, стоит проверить замером`,
    weak: (f) => `Слабое место для ${RU.formatGen[f]}`,
    risky: (f, n) => `${cap(RU.formatNoun[f])} рискованно: ${n} ${pluralRu(n, ["конкурент", "конкурента", "конкурентов"])} рядом`,
    noData: "Мало данных об этом месте: жители и точки рядом неизвестны, оценка условная",
  },
  reason: {
    top: (a, av, b, bv) => `${a} ${av} из 100, ${b.toLowerCase()} ${bv} из 100.`,
    tie: (n) => `Оценка как у №${n}, но по точному расчёту чуть ниже — поэтому место ниже в списке.`,
    tieDaytime: (n) => `Оценка как у №${n}, у №${n} выше дневной поток.`,
    rentUnknown: "Нет данных об аренде.",
    rentEstimated: "Аренда — оценка по району.",
  },
  rentCmp: {
    districtMedian: (n) => `Медиана района, ${n} объявл.`, cityMedian: (n) => `Медиана по городу, ${n} объявл.`, near: (n) => `Рядом (1 км), ${n} объявл.`, unit: "$/м²/мес",
    cheaper: (p) => `Аренда рядом на ${p} % дешевле района`, pricier: (p) => `Аренда рядом на ${p} % дороже района`, atMarket: "Аренда рядом по рынку района",
    fewInDistrict: "мало объявлений в районе",
  },
  sourceName: {
    "olx-rent-snapshot": "по объявлениям OLX.uz, ставки, не сделки",
    "overture-places": "Overture Maps, places", "overture-buildings": "Overture Maps, buildings", "egov-atm": "data.egov.uz, банкоматы ЦБ",
    "egov-mvd-cameras": "data.egov.uz, камеры МВД", "nuqta-dasymetric": "Дасиметрия Nuqta (SIAT 246 × здания Overture)", "meta-hrsl": "Meta HRSL, доли",
    "siat-246": "SIAT, население районов", "siat-2157": "SIAT, субъекты торговли", "egov-msb-wage": "data.egov.uz, ФОТ МСБ 2-002-0055", "olx-rent": "OLX.uz, аренда коммерческой недвижимости",
    "nuqta-score": "Скоринг Nuqta по гриду 500 м",
  },
  scoreLabel: "Оценка",
};

const UZ: Dict = {
  near: (d, l) => `${d}, ${l} yonida`,
  farFrom: (d, l, m) => `${d}, ${l} dan ${m} m`,
  quarter: (d) => `${d}, kvartal markazi`,
  areaLine: (d) => `${d} tumani, Toshkent`,
  formatNoun: { coffee: "qahvaxona", lavash: "lavash", pharmacy: "dorixona", minimarket: "minimarket" },
  formatGen: { coffee: "qahvaxona", lavash: "lavashxona", pharmacy: "dorixona", minimarket: "minimarket" },
  components: { resident: "Yaqin aholi", daytime: "Kunduzgi oqim", pyatak: "Umumiy ovqatlanish yaqinda", wealth: "To'lov qobiliyati", momentum: "Tuman dinamikasi", competition: "Raqobatchilar kam" },
  clusterComponent: "O'xshash joylar klasteri",
  sections: { people: "Yaqindagi odamlar", nearby: "Yaqinda nima bor", demand: "Mijoz olib keladiganlar", money: "Pul", district: "Tuman", rent: "Ijara", sources: "Manbalar" },
  f: {
    residents: "500 m ichida aholi", women: "Ayollar", youth: "Yoshlar 15–24", buildings: "500 m kvartaldagi binolar", apartments: "Kvartaldagi ko'p qavatli uylar",
    food: "500 m ichida ovqatlanish joylari",
    competitors300: (f) => `Raqobatchilar (${UZ.formatNoun[f]}) 300 m ichida`, competitors500: (f) => `Raqobatchilar (${UZ.formatNoun[f]}) 500 m ichida`, cluster500: (f) => `O'xshash joylar (${UZ.formatNoun[f]}) 500 m ichida`,
    atms: "500 m ichida bankomatlar", cameras: "500 m ichida IIV kameralari",
    wage: "Tumanda KOB o'rtacha ish haqi", districtPop: "Tuman aholisi", tradeGrowth: "Savdo subyektlari yillik o'sishi", newMsb: "1000 aholiga yangi KOB",
    rentMedian: "1 km ichida ijara medianasi", rentListings: "1 km ichida ijara e'lonlari", rentUnknown: "Ijara ma'lumotlari yo'q", rentListing: "Ijaraga joy", areaM2: "Maydon",
    rentDistrict: "Ijara stavkasi, tuman medianasi",
    competitorsRing: (f, m) => `Raqobatchilar (${UZ.formatNoun[f]}) ${m} m gacha, qo'shni kvartallar bilan`,
    weightedNeighbours: (f, cluster) => `Indeks: ${cluster ? "o'xshash joylar" : "raqobatchilar"} (${UZ.formatNoun[f]}) yaqinda, masofa hisobga olingan, bahodagidek`,
    anchorsTotal: "1 km ichida mijoz olib keladigan joylar",
    anchorGroup: { office: "1 km ichida ofislar va muassasalar", study: "1 km ichida OTM, kollej va maktablar", medical: "1 km ichida shifoxona va klinikalar", transit: "1 km ichida vokzal va transport", mall: "1 km ichida savdo markazlari", market: "1 km ichida bozorlar", other: "1 km ichida bank, mehmonxona, sport" },
  },
  noData: "ma'lumot yo'q",
  anchorKind: { office: "ofis", study: "ta'lim", medical: "tibbiyot", transit: "transport", mall: "savdo markazi", market: "bozor", other: "yaqinda" },
  units: { people: "kishi", pct: "%", wage: "mln so'm/oy", usdMonth: "$/oy", m2: "m²", pcs: "ta" },
  tags: {
    manyCompetitors: "raqobatchilar ko'p", fewCompetitors: "raqobatchilar kam", noCompetitors: "raqobatchilar yo'q",
    aboveDistrict: "tuman o'rtachasidan yuqori", belowDistrict: "tuman o'rtachasidan past", atDistrict: "tuman darajasida",
    strongCluster: "yaqinda ovqatlanish joylari ko'p", weakCluster: "yaqinda ovqatlanish joylari kam", approxCoords: "e'lon koordinatalari taxminiy",
    clusterWeak: (n) => (n === 0 ? "qo'shnilar yo'q, klaster yo'q" : "kam, klaster kuchsiz"), clusterGood: "klaster bor, odamlar shu yerga keladi", clusterSaturated: "ko'p, bozor to'yingan", shareDemand: "ko'p, talabni bo'lishadi",
    clusterMid: (sat) => (sat ? "ko'p, bozor to'yinishga yaqin" : "klaster kichik"), rivalMid: "raqobatchilar shahar o'rtachasidek",
    thinData: "raqobatchilar haqida ma'lumot kam",
    rentDistrictEstimate: "tuman bo'yicha baho", fewListings: "yaqin atrof medianasi uchun kam",
    demandStrong: (f) => `kunduzi ${UZ.formatNoun[f]} uchun mijozlar bo'ladi`, demandWeak: "kunduzi kelishga sabab kam",
  },
  verdict: {
    strong: (f) => `${cap(UZ.formatGen[f])} uchun kuchli joy`,
    ok: (f) => `${cap(UZ.formatGen[f])} uchun o'rtacha joy, o'lchov bilan tekshirish kerak`,
    weak: (f) => `${cap(UZ.formatGen[f])} uchun kuchsiz joy`,
    risky: (f, n) => `${cap(UZ.formatNoun[f])} xavfli: yaqinda ${n} ta raqobatchi`,
    noData: "Bu joy haqida ma'lumot kam: aholi va yaqin atrofdagi joylar noma'lum, baho shartli",
  },
  reason: {
    top: (a, av, b, bv) => `${a} 100 dan ${av}, ${b.toLowerCase()} 100 dan ${bv}.`,
    tie: (n) => `Baho №${n} bilan teng, lekin aniq hisobda biroz past — shuning uchun roʻyxatda pastroq.`,
    tieDaytime: (n) => `Baho №${n} bilan teng, №${n} da kunduzgi oqim yuqoriroq.`,
    rentUnknown: "Ijara bo'yicha ma'lumot yo'q.",
    rentEstimated: "Ijara — tuman bo'yicha baho.",
  },
  rentCmp: {
    districtMedian: (n) => `Tuman medianasi, ${n} ta e'lon`, cityMedian: (n) => `Shahar medianasi, ${n} ta e'lon`, near: (n) => `Yaqin atrofda (1 km), ${n} ta e'lon`, unit: "$/m²/oy",
    cheaper: (p) => `Yaqin atrofda ijara tumandagidan ${p} % arzon`, pricier: (p) => `Yaqin atrofda ijara tumandagidan ${p} % qimmat`, atMarket: "Yaqin atrofda ijara tuman bozori darajasida",
    fewInDistrict: "tumanda e'lonlar kam",
  },
  sourceName: {
    "olx-rent-snapshot": "OLX.uz e'lonlari bo'yicha, kelishuv emas",
    "overture-places": "Overture Maps, places", "overture-buildings": "Overture Maps, buildings", "egov-atm": "data.egov.uz, MB bankomatlari",
    "egov-mvd-cameras": "data.egov.uz, IIV kameralari", "nuqta-dasymetric": "Nuqta dasimetriyasi (SIAT 246 × Overture binolari)", "meta-hrsl": "Meta HRSL, ulushlar",
    "siat-246": "SIAT, tumanlar aholisi", "siat-2157": "SIAT, savdo subyektlari", "egov-msb-wage": "data.egov.uz, KOB ish haqi fondi 2-002-0055", "olx-rent": "OLX.uz, tijorat ko'chmas mulk ijarasi",
    "nuqta-score": "Nuqta 500 m to'r bo'yicha skoringi",
  },
  scoreLabel: "Baho",
};

const EN: Dict = {
  near: (d, l) => `${d}, near ${l}`,
  farFrom: (d, l, m) => `${d}, ${m} m from ${l}`,
  quarter: (d) => `${d}, block centre`,
  areaLine: (d) => `${d}, Tashkent`,
  formatNoun: { coffee: "coffee shop", lavash: "fast food", pharmacy: "pharmacy", minimarket: "minimarket" },
  formatGen: { coffee: "a coffee shop", lavash: "fast food", pharmacy: "a pharmacy", minimarket: "a minimarket" },
  components: { resident: "Residents nearby", daytime: "Daytime traffic", pyatak: "Food spots nearby", wealth: "Spending power", momentum: "District growth", competition: "Few competitors" },
  clusterComponent: "Cluster of similar places",
  sections: { people: "People nearby", nearby: "What is nearby", demand: "Who brings customers", money: "Money", district: "District", rent: "Rent", sources: "Sources" },
  f: {
    residents: "Residents within 500 m", women: "Women", youth: "Young people 15–24", buildings: "Buildings in the 500 m block", apartments: "Apartment blocks in the block",
    food: "Food spots within 500 m",
    competitors300: (f) => `Competitors (${EN.formatNoun[f]}) within 300 m`, competitors500: (f) => `Competitors (${EN.formatNoun[f]}) within 500 m`, cluster500: (f) => `Similar places (${EN.formatNoun[f]}) within 500 m`,
    atms: "ATMs within 500 m", cameras: "Police cameras within 500 m",
    wage: "Average small-business wage in the district", districtPop: "District population", tradeGrowth: "Growth in retail businesses over a year", newMsb: "New small businesses per 1000 residents",
    rentMedian: "Median rent within 1 km", rentListings: "Rental listings within 1 km", rentUnknown: "No rent data", rentListing: "Premises for rent", areaM2: "Area",
    rentDistrict: "Rent rate, district median",
    competitorsRing: (f, m) => `Competitors (${EN.formatNoun[f]}) up to ${m} m, including neighbouring blocks`,
    weightedNeighbours: (f, cluster) => `Index: ${cluster ? "similar places" : "competitors"} (${EN.formatNoun[f]}) nearby, distance-weighted as in the score`,
    anchorsTotal: "Places that bring customers within 1 km",
    anchorGroup: { office: "Offices and institutions within 1 km", study: "Universities, colleges and schools within 1 km", medical: "Hospitals and clinics within 1 km", transit: "Stations and transport within 1 km", mall: "Shopping malls within 1 km", market: "Markets within 1 km", other: "Banks, hotels and sports within 1 km" },
  },
  noData: "no data",
  anchorKind: { office: "office", study: "education", medical: "medical", transit: "transport", mall: "mall", market: "market", other: "nearby" },
  units: { people: "people", pct: "%", wage: "m UZS/month", usdMonth: "$/month", m2: "m²", pcs: "" },
  tags: {
    manyCompetitors: "many competitors", fewCompetitors: "few competitors", noCompetitors: "no competitors",
    aboveDistrict: "above the district average", belowDistrict: "below the district average", atDistrict: "around the district average",
    strongCluster: "many food spots nearby", weakCluster: "few food spots nearby", approxCoords: "listing coordinates are approximate",
    clusterWeak: (n) => (n === 0 ? "no neighbours, no cluster" : "few, the cluster is weak"), clusterGood: "there is a cluster, people come here", clusterSaturated: "many, the market is saturated", shareDemand: "many, they share demand",
    clusterMid: (sat) => (sat ? "many, the market is close to saturation" : "a small cluster"), rivalMid: "competitors at the city average",
    thinData: "little data on competitors",
    demandStrong: (f) => `daytime customers for ${EN.formatGen[f]}`, demandWeak: "few reasons to come here in the daytime",
    rentDistrictEstimate: "district estimate", fewListings: "too few for a local median",
  },
  verdict: {
    strong: (f) => `Strong place for ${EN.formatGen[f]}`,
    ok: (f) => `Decent place for ${EN.formatGen[f]}, worth checking with a camera`,
    weak: (f) => `Weak place for ${EN.formatGen[f]}`,
    risky: (f, n) => `${cap(EN.formatNoun[f])} is risky here: ${n} ${n === 1 ? "competitor" : "competitors"} nearby`,
    noData: "Little data on this place: residents and nearby businesses are unknown, the score is tentative",
  },
  reason: {
    top: (a, av, b, bv) => `${a} ${av} of 100, ${b.toLowerCase()} ${bv} of 100.`,
    tie: (n) => `Same score as No. ${n}, but slightly lower in the exact calculation, so it ranks below.`,
    tieDaytime: (n) => `Same score as No. ${n}, which has higher daytime traffic.`,
    rentUnknown: "No rent data.",
    rentEstimated: "Rent is a district estimate.",
  },
  rentCmp: {
    districtMedian: (n) => `District median, ${n} listings`, cityMedian: (n) => `City median, ${n} listings`, near: (n) => `Nearby (1 km), ${n} listings`, unit: "$/m²/month",
    cheaper: (p) => `Rent nearby is ${p}% cheaper than the district`, pricier: (p) => `Rent nearby is ${p}% higher than the district`, atMarket: "Rent nearby is at the district market level",
    fewInDistrict: "few listings in the district",
  },
  sourceName: {
    "olx-rent-snapshot": "based on OLX.uz listings, asking prices, not deals",
    "overture-places": "Overture Maps, places", "overture-buildings": "Overture Maps, buildings", "egov-atm": "data.egov.uz, Central Bank ATMs",
    "egov-mvd-cameras": "data.egov.uz, police cameras", "nuqta-dasymetric": "Nuqta population model (SIAT 246 × Overture buildings)", "meta-hrsl": "Meta HRSL, shares",
    "siat-246": "SIAT, district population", "siat-2157": "SIAT, retail businesses", "egov-msb-wage": "data.egov.uz, small-business payroll 2-002-0055", "olx-rent": "OLX.uz, commercial property rent",
    "nuqta-score": "Nuqta scoring on a 500 m grid",
  },
  scoreLabel: "Score",
};

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const PLACE_DICT: Record<Lang, Dict> = { ru: RU, uz: UZ, en: EN };
