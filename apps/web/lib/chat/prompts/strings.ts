// Тексты бота (ru/uz). Весь пользовательский текст чата живёт здесь, не в логике.
import type { Format, Lang } from "@nuqta/contracts";

type Dict = {
  parsedIntro: string;
  shortlistIntro: string; // {n} {title} {score}
  placeIntro: string; // {title} {score}
  offerIntro: string;
  resultIntro: string; // {weekday}
  resultDemo: string;
  passportIntro: string; // {title} {area}
  questionIntro: string;
  orderedIntro: string;
  genericIntro: string;
  ungrounded: string;
  errorInternal: string;
  errorThread: string;
  errorBadRequest: string;
  errorTooLong: string;
  errorRateLimited: string;
  questionFormat: string;
  questionDistrict: string;
  questionDistrictGeo: string;
  formats: Record<Format, string>;
  actionPrefix: string;
  tooManySteps: string;
  scheduledIntro: string; // {title} {days} {date}
  compareIntro: string; // {title} {score}
  notFound: string;
  relaxedIntro: string; // {rent}
  mapIntro: string;
  noPassport: string;
  orderMinDays: string; // {min}
  orderBadDate: string;
  orderDuplicate: string; // {title} {days} {date}
  measurementNotFound: string;
  formatAsk: string;
  whyFormat: string; // {format}
  whyPros: string; // {pros}
  whyRisk: string; // {risk}
  whyNext: string;
  formatSkip: string;
  rescheduleNo: string; // {date}
  onlyTashkent: string;
  priceList: string; // {list} {min}
  measureWindow: string; // {window} {hours}
  measureNoWindow: string; // {window}
  extendYes: string; // {days} {price}
  extendNo: string; // {days}
  landmarkFound: string; // {place} {district}
};

export const STRINGS: Record<Lang, Dict> = {
  ru: {
    parsedIntro: "Вот как я вас понял. Проверьте, всё ли верно.",
    shortlistIntro: "Нашёл {n} адреса. Лучший — {title}, оценка {score} из 100.",
    placeIntro: "{title}: оценка {score} из 100. Вот главное об адресе.",
    offerIntro: "Можно поставить камеру и увидеть реальный поток у двери. Выберите срок.",
    resultIntro: "Замер готов: в будний день мимо проходит около {weekday} человек.",
    resultDemo: "Это демо-данные.",
    passportIntro: "Паспорт точки «{title}», {area} м², готов. Им можно делиться по ссылке.",
    questionIntro: "Уточню один момент.",
    orderedIntro: "Замер заказан, монтажник свяжется с вами.",
    genericIntro: "Готово.",
    ungrounded: "Показываю данные из карточек ниже.",
    errorInternal: "Не получилось обработать запрос. Попробуйте ещё раз.",
    errorThread: "Не нашли этот диалог. Откройте место из списка ещё раз.",
    errorBadRequest: "Некорректный запрос.",
    errorTooLong: "Сообщение слишком длинное: до {max} символов. Сократите, пожалуйста.",
    errorRateLimited: "Слишком много сообщений подряд. Подождите {min} мин. и попробуйте снова.",
    questionFormat: "Какой формат бизнеса вы хотите открыть?",
    questionDistrict: "В каком районе искать?",
    questionDistrictGeo: "Не нашёл этот адрес точно. В каком районе искать?",
    formats: { coffee: "Кофейня", lavash: "Лаваш", pharmacy: "Аптека", minimarket: "Магазин у дома" },
    actionPrefix: "Пользователь нажал кнопку",
    tooManySteps: "Слишком много шагов обработки.",
    scheduledIntro: "Замер у «{title}» заказан: {days} дн. с {date}.",
    compareIntro: "По оценке лучше всех {title}: {score} из 100.",
    notFound: "По такому запросу не нашёл хотя бы трёх мест с данными. Попробуйте другой район.",
    relaxedIntro: "С арендой до ${rent} мест мало, показываю лучшие без этого фильтра.",
    mapIntro: "Открываю карту района.",
    noPassport: "Паспорта точки пока нет. Напишите, что сдаёте помещение, и я его соберу.",
    orderMinDays: "Меньше {min} дней не ставим: монтаж и демонтаж — выезд двух человек, за 1 день вы платили бы за установку, а не за данные. Выберите срок от {min} дней.",
    orderBadDate: "На эту дату замер не начать: дата прошла или её нет в календаре. Выберите день начала.",
    orderDuplicate: "Этот замер уже заказан: «{title}», {days} дн. с {date}. Второй раз не оформляю.",
    measurementNotFound: "Не нашёл такой замер у вас. Откройте его из списка замеров.",
    formatAsk: "Под какой бизнес смотрим это место? Оценка зависит от формата.",
    whyFormat: "Считаю под формат «{format}» — его вы выбрали для этого места; другой формат можно выбрать кнопкой.",
    whyPros: "Сильнее всего здесь: {pros}.",
    whyRisk: "Слабое место: {risk}.",
    whyNext: "Проверить на деле можно замером камерой у двери.",
    formatSkip: "Без формата оценку не посчитать: она для кофейни и аптеки разная. Выберите ближайший вариант.",
    rescheduleNo: "Перенести дату уже заказанного замера в чате пока нельзя: он стоит с {date}. Второй замер вместо переноса не оформляю.",
    onlyTashkent: "Пока считаем только Ташкент: данных по другим городам у нас нет. Могу подобрать место в любом районе Ташкента.",
    priceList: "Замер камерой у двери: {list}. Меньше {min} дней не ставим: монтаж и демонтаж — выезд двух человек.",
    measureWindow: "По замеру {window} у двери проходит: {hours}.",
    measureNoWindow: "В замере нет данных за {window}.",
    extendYes: "Замер шёл {days} дн., выходных в данных нет. Продлить до недели — доплата {price} сум, камера уже стоит, монтажа заново нет.",
    extendNo: "Замер шёл {days} дн., будни и выходные в данных уже есть — по данным продлевать незачем.",
    landmarkFound: "Ориентир «{place}» — это {district}, ищу там.",
  },
  uz: {
    parsedIntro: "Sizni shunday tushundim. Hammasi to'g'rimi, tekshiring.",
    shortlistIntro: "{n} ta manzil topdim. Eng yaxshisi — {title}, baho 100 dan {score}.",
    placeIntro: "{title}: baho 100 dan {score}. Manzil haqida asosiysi.",
    offerIntro: "Kamera qo'yib, eshik oldidagi haqiqiy oqimni ko'rish mumkin. Muddatni tanlang.",
    resultIntro: "O'lchov tayyor: ish kunida yonidan taxminan {weekday} kishi o'tadi.",
    resultDemo: "Bu demo-ma'lumotlar.",
    passportIntro: "«{title}» nuqta pasporti, {area} m², tayyor. Havola orqali ulashish mumkin.",
    questionIntro: "Bir narsani aniqlashtiraman.",
    orderedIntro: "O'lchov buyurtma qilindi, montajchi siz bilan bog'lanadi.",
    genericIntro: "Tayyor.",
    ungrounded: "Quyidagi kartochkalardagi ma'lumotlarni ko'rsataman.",
    errorInternal: "So'rovni bajarib bo'lmadi. Qayta urinib ko'ring.",
    errorThread: "Bu suhbat topilmadi. Joyni ro'yxatdan qayta oching.",
    errorBadRequest: "Noto'g'ri so'rov.",
    errorTooLong: "Xabar juda uzun: {max} belgigacha. Qisqartiring.",
    errorRateLimited: "Xabarlar juda ko'p. {min} daqiqa kutib, qayta urinib ko'ring.",
    questionFormat: "Qaysi biznes formatini ochmoqchisiz?",
    questionDistrict: "Qaysi tumandan qidiray?",
    questionDistrictGeo: "Bu manzilni aniq topa olmadim. Qaysi tumandan qidiray?",
    formats: { coffee: "Qahvaxona", lavash: "Lavash", pharmacy: "Dorixona", minimarket: "Uy yonidagi do'kon" },
    actionPrefix: "Foydalanuvchi tugmani bosdi",
    tooManySteps: "Juda ko'p qadam.",
    scheduledIntro: "«{title}» yonida o'lchov buyurtma qilindi: {days} kun, {date} dan.",
    compareIntro: "Baho bo'yicha eng yaxshisi {title}: 100 dan {score}.",
    notFound: "Bu so'rov bo'yicha ma'lumotli kamida uchta joy topilmadi. Boshqa tumanni sinab ko'ring.",
    relaxedIntro: "${rent} gacha ijara bilan joylar kam, bu filtrsiz eng yaxshilarini ko'rsataman.",
    mapIntro: "Tuman xaritasini ochaman.",
    noPassport: "Nuqta pasporti hali yo'q. Xonani ijaraga berishingizni yozing, men uni yig'aman.",
    orderMinDays: "{min} kundan kam qo'ymaymiz: o'rnatish va yechish — ikki kishining chiqishi, 1 kunda siz ma'lumot uchun emas, o'rnatish uchun to'lardingiz. {min} kundan boshlab muddat tanlang.",
    orderBadDate: "Bu sanadan o'lchovni boshlab bo'lmaydi: sana o'tib ketgan yoki kalendarda yo'q. Boshlanish kunini tanlang.",
    orderDuplicate: "Bu o'lchov allaqachon buyurtma qilingan: «{title}», {days} kun, {date} dan. Ikkinchi marta rasmiylashtirmayman.",
    measurementNotFound: "Bunday o'lchovni topmadim. Uni o'lchovlar ro'yxatidan oching.",
    formatAsk: "Bu joyni qaysi biznes uchun ko'ryapmiz? Baho formatga bog'liq.",
    whyFormat: "«{format}» formati bo'yicha hisoblayman — bu joy uchun siz shuni tanlagansiz; boshqa formatni tugma bilan tanlash mumkin.",
    whyPros: "Bu yerda eng kuchlisi: {pros}.",
    whyRisk: "Zaif tomoni: {risk}.",
    whyNext: "Amalda tekshirish uchun eshik oldiga kamera qo'yish mumkin.",
    formatSkip: "Formatsiz bahoni hisoblab bo'lmaydi: qahvaxona va dorixona uchun u har xil. Eng yaqin variantni tanlang.",
    rescheduleNo: "Buyurtma qilingan o'lchov sanasini chatda hozircha ko'chirib bo'lmaydi: u {date} dan boshlanadi. Ko'chirish o'rniga ikkinchi o'lchovni rasmiylashtirmayman.",
    onlyTashkent: "Hozircha faqat Toshkentni hisoblaymiz: boshqa shaharlar bo'yicha ma'lumot yo'q. Toshkentning istalgan tumanidan joy tanlab beraman.",
    priceList: "Eshik oldida kamera bilan o'lchov: {list}. {min} kundan kam qo'ymaymiz: o'rnatish va yechish — ikki kishining chiqishi.",
    measureWindow: "O'lchov bo'yicha {window} eshik oldidan o'tadi: {hours}.",
    measureNoWindow: "O'lchovda {window} uchun ma'lumot yo'q.",
    extendYes: "O'lchov {days} kun davom etdi, dam olish kunlari ma'lumotda yo'q. Bir haftagacha uzaytirish — qo'shimcha {price} so'm, kamera turibdi, qayta o'rnatish yo'q.",
    extendNo: "O'lchov {days} kun davom etdi, ish va dam olish kunlari ma'lumotda bor — ma'lumot bo'yicha uzaytirishga sabab yo'q.",
    landmarkFound: "«{place}» mo'ljali — {district}, shu yerdan qidiraman.",
  },
};

export function t(lang: Lang, key: Exclude<keyof Dict, "formats">, vars: Record<string, string | number> = {}): string {
  return STRINGS[lang][key].replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
}

/** Число для текста: тысячи через пробел-разделитель, как в карточках. */
export function fmtNum(n: number | string): string {
  if (typeof n === "string") return n;
  return Number.isInteger(n) ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") : String(n);
}
