// Тексты карточек места на ru/uz. Данные, не логика: шаблоны собирает build.ts из чисел.
import type { ComponentKey, Format, Lang } from "@nuqta/contracts";

export const DISTRICT_NAMES: Record<string, { ru: string; uz: string }> = {
  Chilonzor: { ru: "Чиланзар", uz: "Chilonzor" },
  Yunusobod: { ru: "Юнусабад", uz: "Yunusobod" },
  "Mirzo Ulugbek": { ru: "Мирзо-Улугбек", uz: "Mirzo Ulug'bek" },
  Yakkasaroy: { ru: "Яккасарай", uz: "Yakkasaroy" },
  Shayhontohur: { ru: "Шайхантахур", uz: "Shayxontohur" },
  Mirobod: { ru: "Мирабад", uz: "Mirobod" },
  Olmazor: { ru: "Алмазар", uz: "Olmazor" },
  Sergeli: { ru: "Сергели", uz: "Sergeli" },
  Yashnobod: { ru: "Яшнабад", uz: "Yashnobod" },
  Uchtepa: { ru: "Учтепа", uz: "Uchtepa" },
  Bektemir: { ru: "Бектемир", uz: "Bektemir" },
  Yangihayot: { ru: "Янгихаёт", uz: "Yangihayot" },
  "Yangi Toshkent": { ru: "Янги Ташкент", uz: "Yangi Toshkent" },
};
export const districtName = (d: string, lang: Lang) => DISTRICT_NAMES[d]?.[lang] ?? d;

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
    demandStrong: (f: Format) => string; demandWeak: string;
  };
  verdict: { strong: (f: Format) => string; ok: (f: Format) => string; weak: (f: Format) => string; risky: (f: Format, n: number) => string };
  reason: { top: (a: string, av: number, b: string, bv: number) => string; tie: (n: number, a: string, b: string) => string; tieDaytime: (n: number) => string; rentUnknown: string };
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
  quarter: (d) => `${d}, центр квартала`,
  areaLine: (d) => `р-н ${d}, Ташкент`,
  formatNoun: { coffee: "кофейня", lavash: "лаваш", pharmacy: "аптека", minimarket: "минимаркет" },
  formatGen: { coffee: "кофейни", lavash: "лавашной", pharmacy: "аптеки", minimarket: "минимаркета" },
  components: { resident: "Жители рядом", daytime: "Дневной поток", pyatak: "Пятак (общепит рядом)", wealth: "Платёжеспособность", momentum: "Динамика района", competition: "Мало конкурентов" },
  clusterComponent: "Кластер похожих мест",
  sections: { people: "Люди рядом", nearby: "Что рядом", demand: "Кто приносит клиентов", money: "Деньги", district: "Район", rent: "Аренда", sources: "Источники" },
  f: {
    residents: "Жители в 500 м", women: "Женщины", youth: "Молодёжь 15–24", buildings: "Зданий в квартале 500 м", apartments: "Многоэтажек в квартале",
    food: "Общепит в 500 м",
    competitors300: (f) => `Конкуренты (${RU.formatNoun[f]}) в 300 м`, competitors500: (f) => `Конкуренты (${RU.formatNoun[f]}) в 500 м`, cluster500: (f) => `Похожие места (${RU.formatNoun[f]}) в 500 м`,
    atms: "Банкоматы в 500 м", cameras: "Камеры МВД в 500 м",
    wage: "Средняя зарплата МСБ в районе", districtPop: "Население района", tradeGrowth: "Рост торговых субъектов за год", newMsb: "Новые МСБ на 1000 жителей",
    rentMedian: "Медиана аренды в 1 км", rentListings: "Объявлений аренды в 1 км", rentUnknown: "Нет данных об аренде в 1 км", rentListing: "Помещение в аренду", areaM2: "Площадь",
    competitorsRing: (f, m) => `Конкуренты (${RU.formatNoun[f]}) до ${m} м, с соседними кварталами`,
    weightedNeighbours: (f, cluster) => `${cluster ? "Похожие места" : "Конкуренты"} (${RU.formatNoun[f]}) рядом с учётом расстояния, как в оценке`,
    anchorsTotal: "Мест, которые приводят клиентов, в 1 км",
    anchorGroup: { office: "Офисы и учреждения в 1 км", study: "Вузы, колледжи и школы в 1 км", medical: "Больницы и клиники в 1 км", transit: "Вокзалы и транспорт в 1 км", mall: "Торговые центры в 1 км", market: "Рынки в 1 км", other: "Банки, гостиницы, спорт в 1 км" },
  },
  noData: "нет данных",
  anchorKind: { office: "офис", study: "учёба", medical: "медицина", transit: "транспорт", mall: "ТЦ", market: "рынок", other: "рядом" },
  units: { people: "чел.", pct: "%", wage: "млн сум/мес", usdMonth: "$/мес", m2: "м²", pcs: "шт." },
  tags: {
    manyCompetitors: "много конкурентов", fewCompetitors: "мало конкурентов", noCompetitors: "конкурентов нет",
    aboveDistrict: "выше среднего по району", belowDistrict: "ниже среднего по району", atDistrict: "на уровне района",
    strongCluster: "сильный пятак", weakCluster: "слабый пятак", approxCoords: "координаты объявлений приблизительные",
    clusterWeak: (n) => (n === 0 ? "соседей нет, кластера нет" : "мало, кластер слабый"), clusterGood: "есть кластер, люди идут сюда", clusterSaturated: "много, рынок насыщен", shareDemand: "много, делят спрос",
    demandStrong: (f) => `днём будут клиенты для ${RU.formatGen[f]}`, demandWeak: "днём мало поводов прийти",
  },
  verdict: {
    strong: (f) => `Сильное место для ${RU.formatGen[f]}`,
    ok: (f) => `Нормальное место для ${RU.formatGen[f]}, стоит проверить замером`,
    weak: (f) => `Слабое место для ${RU.formatGen[f]}`,
    risky: (f, n) => `${cap(RU.formatNoun[f])} рискованно: ${n} конкурентов рядом`,
  },
  reason: {
    top: (a, av, b, bv) => `${a} ${av} из 100, ${b.toLowerCase()} ${bv} из 100.`,
    tie: (n, a, b) => `Оценка как у №${n}, но без округления чуть ниже (${a} против ${b}).`,
    tieDaytime: (n) => `Оценка как у №${n}, у №${n} выше дневной поток.`,
    rentUnknown: "Нет данных об аренде.",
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
    rentMedian: "1 km ichida ijara medianasi", rentListings: "1 km ichida ijara e'lonlari", rentUnknown: "1 km ichida ijara ma'lumotlari yo'q", rentListing: "Ijaraga joy", areaM2: "Maydon",
    competitorsRing: (f, m) => `Raqobatchilar (${UZ.formatNoun[f]}) ${m} m gacha, qo'shni kvartallar bilan`,
    weightedNeighbours: (f, cluster) => `${cluster ? "O'xshash joylar" : "Raqobatchilar"} (${UZ.formatNoun[f]}) yaqinda, masofa hisobga olingan, bahodagidek`,
    anchorsTotal: "1 km ichida mijoz olib keladigan joylar",
    anchorGroup: { office: "1 km ichida ofislar va muassasalar", study: "1 km ichida OTM, kollej va maktablar", medical: "1 km ichida shifoxona va klinikalar", transit: "1 km ichida vokzal va transport", mall: "1 km ichida savdo markazlari", market: "1 km ichida bozorlar", other: "1 km ichida bank, mehmonxona, sport" },
  },
  noData: "ma'lumot yo'q",
  anchorKind: { office: "ofis", study: "ta'lim", medical: "tibbiyot", transit: "transport", mall: "savdo markazi", market: "bozor", other: "yaqinda" },
  units: { people: "kishi", pct: "%", wage: "mln so'm/oy", usdMonth: "$/oy", m2: "m²", pcs: "ta" },
  tags: {
    manyCompetitors: "raqobatchilar ko'p", fewCompetitors: "raqobatchilar kam", noCompetitors: "raqobatchilar yo'q",
    aboveDistrict: "tuman o'rtachasidan yuqori", belowDistrict: "tuman o'rtachasidan past", atDistrict: "tuman darajasida",
    strongCluster: "kuchli savdo nuqtasi", weakCluster: "kuchsiz savdo nuqtasi", approxCoords: "e'lon koordinatalari taxminiy",
    clusterWeak: (n) => (n === 0 ? "qo'shnilar yo'q, klaster yo'q" : "kam, klaster kuchsiz"), clusterGood: "klaster bor, odamlar shu yerga keladi", clusterSaturated: "ko'p, bozor to'yingan", shareDemand: "ko'p, talabni bo'lishadi",
    demandStrong: (f) => `kunduzi ${UZ.formatNoun[f]} uchun mijozlar bo'ladi`, demandWeak: "kunduzi kelishga sabab kam",
  },
  verdict: {
    strong: (f) => `${cap(UZ.formatGen[f])} uchun kuchli joy`,
    ok: (f) => `${cap(UZ.formatGen[f])} uchun o'rtacha joy, o'lchov bilan tekshirish kerak`,
    weak: (f) => `${cap(UZ.formatGen[f])} uchun kuchsiz joy`,
    risky: (f, n) => `${cap(UZ.formatNoun[f])} xavfli: yaqinda ${n} ta raqobatchi`,
  },
  reason: {
    top: (a, av, b, bv) => `${a} 100 dan ${av}, ${b.toLowerCase()} 100 dan ${bv}.`,
    tie: (n, a, b) => `Baho №${n} bilan teng, lekin yaxlitlanmagan baho pastroq (${a} va ${b}).`,
    tieDaytime: (n) => `Baho №${n} bilan teng, №${n} da kunduzgi oqim yuqoriroq.`,
    rentUnknown: "Ijara bo'yicha ma'lumot yo'q.",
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

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const PLACE_DICT: Record<Lang, Dict> = { ru: RU, uz: UZ };
