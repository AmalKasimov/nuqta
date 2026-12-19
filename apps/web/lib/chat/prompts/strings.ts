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
  errorBadRequest: string;
  questionFormat: string;
  questionDistrict: string;
  questionDistrictGeo: string;
  formats: Record<Format, string>;
  actionPrefix: string;
  tooManySteps: string;
};

export const STRINGS: Record<Lang, Dict> = {
  ru: {
    parsedIntro: "Вот как я вас понял. Проверьте, всё ли верно.",
    shortlistIntro: "Нашёл {n} адреса. Лучший — {title}, скор {score}.",
    placeIntro: "{title}: скор {score}. Вот главное об адресе.",
    offerIntro: "Можно поставить камеру и увидеть реальный поток у двери. Выберите срок.",
    resultIntro: "Замер готов: в будний день мимо проходит около {weekday} человек.",
    resultDemo: "Это демо-данные.",
    passportIntro: "Паспорт точки «{title}», {area} м², готов. Им можно делиться по ссылке.",
    questionIntro: "Уточню один момент.",
    orderedIntro: "Замер заказан, монтажник свяжется с вами.",
    genericIntro: "Готово.",
    ungrounded: "Показываю данные из карточек ниже.",
    errorInternal: "Не получилось обработать запрос. Попробуйте ещё раз.",
    errorBadRequest: "Некорректный запрос.",
    questionFormat: "Какой формат бизнеса вы хотите открыть?",
    questionDistrict: "В каком районе искать?",
    questionDistrictGeo: "Не нашёл этот адрес точно. В каком районе искать?",
    formats: { coffee: "Кофейня", lavash: "Лаваш", pharmacy: "Аптека", minimarket: "Магазин у дома" },
    actionPrefix: "Пользователь нажал кнопку",
    tooManySteps: "Слишком много шагов обработки.",
  },
  uz: {
    parsedIntro: "Sizni shunday tushundim. Hammasi to'g'rimi, tekshiring.",
    shortlistIntro: "{n} ta manzil topdim. Eng yaxshisi — {title}, ball {score}.",
    placeIntro: "{title}: ball {score}. Manzil haqida asosiysi.",
    offerIntro: "Kamera qo'yib, eshik oldidagi haqiqiy oqimni ko'rish mumkin. Muddatni tanlang.",
    resultIntro: "O'lchov tayyor: ish kunida yonidan taxminan {weekday} kishi o'tadi.",
    resultDemo: "Bu demo-ma'lumotlar.",
    passportIntro: "«{title}» nuqta pasporti, {area} m², tayyor. Havola orqali ulashish mumkin.",
    questionIntro: "Bir narsani aniqlashtiraman.",
    orderedIntro: "O'lchov buyurtma qilindi, montajchi siz bilan bog'lanadi.",
    genericIntro: "Tayyor.",
    ungrounded: "Quyidagi kartochkalardagi ma'lumotlarni ko'rsataman.",
    errorInternal: "So'rovni bajarib bo'lmadi. Qayta urinib ko'ring.",
    errorBadRequest: "Noto'g'ri so'rov.",
    questionFormat: "Qaysi biznes formatini ochmoqchisiz?",
    questionDistrict: "Qaysi tumandan qidiray?",
    questionDistrictGeo: "Bu manzilni aniq topa olmadim. Qaysi tumandan qidiray?",
    formats: { coffee: "Qahvaxona", lavash: "Lavash", pharmacy: "Dorixona", minimarket: "Uy yonidagi do'kon" },
    actionPrefix: "Foydalanuvchi tugmani bosdi",
    tooManySteps: "Juda ko'p qadam.",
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
