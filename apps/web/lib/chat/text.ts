// Нормализация текста до регулярок и чистка ответа модели перед показом. Чистые функции, без данных.

/** Узбекский апостроф пишут по-разному (ʻ ʼ ‘ ’ ` ′): до любой регулярки приводим к ' — «o‘lchov» = «o'lchov». */
export function normApostrophes(text: string): string {
  return text.replace(/[ʻʼ‘’`′ʹ]/g, "'");
}

/**
 * Ответ модели — простой текст (docs/09): без **жирного**, `кода`, заголовков «#», маркеров списков.
 * Абзацы (пустая строка) сохраняются, нумерация «1.» в начале строки убирается вместе с маркером.
 */
export function plainText(text: string): string {
  return text
    .split("\n")
    .map((line) => line
      .replace(/^\s{0,3}#{1,6}\s+/, "")
      .replace(/^\s*(?:[-*•–—]|\d{1,2}[.)])\s+/, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/__(.+?)__/g, "$1")
      .replace(/(^|[\s(«])\*(?!\s)([^*\n]+?)\*(?=[\s.,;:!?)»]|$)/g, "$1$2")
      .replace(/`([^`\n]+)`/g, "$1")
      .replace(/\*{2,}|_{2,}/g, "")
      .trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** «Не знаю», «любой», «подскажите», «всё равно» — человек не хочет отвечать на этот вопрос: слот пропускаем. */
export const DONT_KNOW_RE = /не\s+знаю|без\s+разниц|вс[её]\s+равно|любо[йея]|люб[ую]ю|подскаж|посоветуй|на\s+ваш\s+выбор|не\s+важно|неважно|затрудняюсь|пропуст|bilmayman|farqi\s+yo'q|istalgan|maslahat\s+bering|o'tkazib|not\s+sure|don't\s+know|no\s+idea|doesn't\s+matter|\bany\b|\bskip\b/i;

/** «Почему кофейня?», «почему?», «почему именно здесь», «за что такая оценка», «nega?» — нужен довод, а не карточка. */
export const WHY_RE = /почему|зачем\s+(?:именно|вы|тут|здесь)|отчего|за\s+что\s+(?:такая|такой|оценк)|с\s+чего\s+(?:вы|ты)\s+(?:взял|решил)|стоит\s+ли|плюсы|минусы|nega(?![\p{L}])|nima\s+uchun|nimaga|\bwhy\b|worth\s+(?:it|rent|tak)|pros\s+and\s+cons/iu;

/**
 * Служебные фразы модели, которые человеку не нужны: проверка цифр, инструменты, округление, «уточню у специалистов»
 * (такой возможности у бота нет), отзыв своих же верных цифр (QA 20.12, C2). Такое предложение выбрасываем целиком.
 */
export const META_RE = new RegExp([
  "инструмент", "без\\s+данных\\s+из", "сверя", "сверил", "сверк\\p{L}*\\s+(?:цифр|с\\s+замер)", "не\\s+проверял", "цифр\\p{L}*\\s+из\\s+прошл", "(?:цифр|данн)\\p{L}*[^.!?]*подтвердил",
  "не\\s+стоит\\s+(?:их\\s+)?использовать", "специалист", "команд\\p{L}*\\s+nuqta", "nuqta\\s+jamoa", "округл", "неокругл",
  "yaxlit", "asbob", "mutaxassis", "tekshirmadim", "tool", "grounded", "rounded", "specialist", "nuqta\\s+team", "cards?\\s+below",
  // «Подробности по карточкам ниже» — и когда карточки нет (QA 20.12): ссылку на карточку не пишем, её и так видно.
  "(?:подробн|смотрите|см\\.|детал)[^.!?]*карточк", "карточк\\p{L}*\\s+ниже", "kartochka\\p{L}*\\s+(?:quyida|pastda)",
].join("|"), "iu");

/** «34 конкурентов» → «34 конкурента»: падеж по числу (1 конкурент, 2–4 конкурента, 5+ конкурентов). */
export function ruPlural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n) % 100, b = a % 10;
  if (a >= 11 && a <= 14) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}
export function fixPlurals(text: string): string {
  return text.replace(/(\d+)(\s+)конкурент(ов|а|)(?![\p{L}])/giu, (_, n: string, sp: string) => `${n}${sp}${ruPlural(Number(n), "конкурент", "конкурента", "конкурентов")}`);
}

/** «76 dan 100» → «100 dan 76»: по-узбекски шкала идёт первой (как «baho 100 dan 76»). */
export function fixUzScale(text: string): string {
  return text.replace(/(?<![\d.,])(\d{1,2}(?:[.,]\d+)?)\s+dan\s+100(?![\d])/g, "100 dan $1");
}

/** Предложения ответа (абзацы сохраняются). */
function sentences(line: string): string[] {
  return line.split(/(?<=[.!?…])\s+/u).filter((s) => s.trim());
}

/**
 * Ответ модели перед показом: простой текст, без служебных фраз, без предложений с цифрами не из данных
 * (keep(n) = false — цифры нет в инструментах/истории), падежи и узбекская шкала поправлены. Пусто — значит ответа нет.
 */
export function cleanModelText(raw: string, keep: (n: number) => boolean = () => true, extract?: (s: string) => number[]): string {
  const out = plainText(raw).split("\n").map((line) => sentences(line)
    .filter((s) => !META_RE.test(s) && (!extract || extract(s).every(keep)))
    .join(" ")).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return fixUzScale(fixPlurals(out));
}
