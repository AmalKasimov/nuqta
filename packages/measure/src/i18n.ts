import type { Lang } from "@nuqta/contracts";

type Dict = {
  source: string; sourceCamera: string; sourcePending: string; tariff: string;
  passersWeekday: string; passersWeekend: string; peak: string; foodCluster: string; carsPerDay: string; incomeIndex: string;
  perDay: string; carsUnit: string; other: string; price: string;
  /** weekendDropPct: на сколько % в выходные меньше людей, чем в будни (отрицательное — больше); null — выходных не было. */
  verdict: (peak: string, weekendDropPct: number | null) => string;
  income: (level: "low" | "mid" | "high") => string;
  zones: Record<"line-sidewalk" | "zone-entrance" | "zone-food" | "zone-stop", string>;
  options: Record<3 | 7 | 30, { label: string; gives: string }>;
  tariffs: Record<"d3" | "w1" | "m1" | "f3" | "chain", { label: string; gives: string }>;
  som: string;
};

export const DICT: Record<Lang, Dict> = {
  ru: {
    source: "Замер Nuqta у двери (демо-данные)",
    sourceCamera: "Замер Nuqta у двери",
    sourcePending: "Замер Nuqta: данных пока нет",
    tariff: "Тариф Nuqta",
    passersWeekday: "Прохожих в будний день",
    passersWeekend: "Прохожих в выходной",
    peak: "Пиковый час",
    foodCluster: "Сворачивают в кластер общепита",
    carsPerDay: "Машин в день",
    incomeIndex: "Индекс дохода по машинам",
    perDay: "чел./день",
    carsUnit: "авто/день",
    other: "другое",
    price: "Цена замера",
    verdict: (p, w) => `Пик с ${p.replace("–", " до ")}` + (w === null ? "" : w > 0 ? `, в выходные людей на ${w}% меньше, чем в будни` : w < 0 ? `, в выходные людей на ${-w}% больше, чем в будни` : ", в будни и выходные поток одинаковый"),
    income: (l) => ({ low: "Машины в основном эконом-класса: делайте ставку на доступные цены", mid: "Машины среднего класса: средний чек на уровне города", high: "Машины дороже среднего по городу: можно держать чек выше" })[l],
    zones: { "line-sidewalk": "Тротуар мимо двери", "zone-entrance": "Наш вход", "zone-food": "Кластер общепита", "zone-stop": "Остановка" },
    tariffs: {
      d3: { label: "3 дня", gives: "Будни: почасовой поток, пик, доля мимо идущих" },
      w1: { label: "Неделя", gives: "Будни и выходные, полный недельный профиль" },
      m1: { label: "Месяц", gives: "Тренд, погода, праздники, сезонность" },
      f3: { label: "3 финалиста × неделя", gives: "Три адреса по неделе, сравнение рядом" },
      chain: { label: "Сеть, подписка", gives: "До 2 точек одновременно, помесячно" },
    },
    som: "сум",
    options: {
      3: { label: "3 дня", gives: "Профиль и устойчивость по дням, с одним выходным" },
      7: { label: "Неделя", gives: "Будни и выходные отдельно, пик, машины по моделям" },
      30: { label: "Месяц", gives: "Тренд, поправка на погоду и праздники" },
    },
  },
  uz: {
    source: "Nuqta eshik oldidagi o'lchovi (demo ma'lumotlar)",
    sourceCamera: "Nuqta eshik oldidagi o'lchovi",
    sourcePending: "Nuqta o'lchovi: hozircha ma'lumot yo'q",
    tariff: "Nuqta tarifi",
    passersWeekday: "Ish kunida o'tuvchilar",
    passersWeekend: "Dam olish kunida o'tuvchilar",
    peak: "Eng gavjum soat",
    foodCluster: "Ovqatlanish joylariga buriladi",
    carsPerDay: "Kuniga mashinalar",
    incomeIndex: "Mashinalar bo'yicha daromad indeksi",
    perDay: "kishi/kun",
    carsUnit: "mashina/kun",
    other: "boshqa",
    price: "O'lchov narxi",
    verdict: (p, w) => `Eng gavjum vaqt ${p}` + (w === null ? "" : w > 0 ? `, dam olish kunlari odam ish kunlariga qaraganda ${w}% kam` : w < 0 ? `, dam olish kunlari odam ${-w}% ko'p` : ", ish va dam olish kunlari oqim bir xil"),
    income: (l) => ({ low: "Asosan ekonom-klass mashinalar: arzon narxlarga tayaning", mid: "O'rta klass mashinalar: o'rtacha chek shahar darajasida", high: "Mashinalar shahar o'rtachasidan qimmat: chekni yuqoriroq qo'yish mumkin" })[l],
    zones: { "line-sidewalk": "Eshik yonidagi trotuar", "zone-entrance": "Bizning kirish", "zone-food": "Ovqatlanish joylari", "zone-stop": "Bekat" },
    tariffs: {
      d3: { label: "3 kun", gives: "Ish kunlari: soatlik oqim, eng gavjum soat, o'tib ketayotganlar ulushi" },
      w1: { label: "Bir hafta", gives: "Ish va dam olish kunlari, to'liq haftalik profil" },
      m1: { label: "Bir oy", gives: "Trend, ob-havo, bayramlar, mavsumiylik" },
      f3: { label: "3 finalist × hafta", gives: "Uchta manzil bir haftadan, yonma-yon taqqoslash" },
      chain: { label: "Tarmoq, obuna", gives: "Bir vaqtda 2 tagacha nuqta, oylik" },
    },
    som: "so'm",
    options: {
      3: { label: "3 kun", gives: "Kunlar bo'yicha oqim va barqarorlik, bitta dam olish kuni bilan" },
      7: { label: "Bir hafta", gives: "Ish va dam olish kunlari alohida, eng gavjum soat, mashina modellari" },
      30: { label: "Bir oy", gives: "Trend, ob-havo va bayramlarga tuzatish" },
    },
  },
  en: {
    source: "Nuqta measurement at the door (demo data)",
    sourceCamera: "Nuqta measurement at the door",
    sourcePending: "Nuqta measurement: no data yet",
    tariff: "Nuqta price list",
    passersWeekday: "Passers-by on a weekday",
    passersWeekend: "Passers-by on a weekend day",
    peak: "Peak hour",
    foodCluster: "Turn towards the food spots",
    carsPerDay: "Cars per day",
    incomeIndex: "Income index by cars",
    perDay: "people/day",
    carsUnit: "cars/day",
    other: "other",
    price: "Measurement price",
    verdict: (p, w) => `Peak at ${p}` + (w === null ? "" : w > 0 ? `, ${w}% fewer people on weekends than on weekdays` : w < 0 ? `, ${-w}% more people on weekends than on weekdays` : ", the same traffic on weekdays and weekends"),
    income: (l) => ({ low: "Mostly economy cars: focus on affordable prices", mid: "Mid-range cars: average spend at the city level", high: "Cars are pricier than the city average: you can aim for a higher spend" })[l],
    zones: { "line-sidewalk": "Pavement past the door", "zone-entrance": "Our entrance", "zone-food": "Food spots", "zone-stop": "Bus stop" },
    tariffs: {
      d3: { label: "3 days", gives: "Weekdays: hourly traffic, peak, share of passers-by" },
      w1: { label: "Week", gives: "Weekdays and weekends, a full weekly profile" },
      m1: { label: "Month", gives: "Trend, weather, holidays, seasonality" },
      f3: { label: "3 finalists × week", gives: "Three addresses for a week each, compared side by side" },
      chain: { label: "Chain subscription", gives: "Up to 2 locations at once, billed monthly" },
    },
    som: "UZS",
    options: {
      3: { label: "3 days", gives: "Profile and day-to-day stability, with one weekend day" },
      7: { label: "Week", gives: "Weekdays and weekends separately, peak, car models" },
      30: { label: "Month", gives: "Trend, adjusted for weather and holidays" },
    },
  },
};
