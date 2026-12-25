// Флаги фич (amal-patch-02): всё новое из патча — за SALES_BOT. Выключен — поведение как на проде до патча.
// Сервер читает SALES_BOT, клиент — NEXT_PUBLIC_SALES_BOT (Next вшивает его при сборке).

/** Бот-продажник, тарифы в сумах, продление замера, бейдж аренды, живая камера. */
export function salesBotOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.SALES_BOT === "1" || env.NEXT_PUBLIC_SALES_BOT === "1";
}

/** Для клиентских компонентов: обращение должно быть буквальным, иначе Next не подставит значение. */
export const SALES_BOT_CLIENT = process.env.NEXT_PUBLIC_SALES_BOT === "1";

/** Возраст прохожих с камеры. Выключен до ответа юриста (kb/product.md, ЗРУ-547): без флага модель даже не скачивается. */
export const AGE_CLIENT = process.env.NEXT_PUBLIC_AGE === "1";

/** amal-patch-02 A3: демо-замер на 3 дня — только будни (выходных в данных нет). Флаг выключен — как было. */
export function weekdaysOnly<T extends { days: number; hourly: { weekday: (number | null)[]; weekend: (number | null)[] } }>(m: T): T {
  if (!salesBotOn() || m.days !== 3) return m;
  return { ...m, hourly: { ...m.hourly, weekend: m.hourly.weekend.map(() => null) } };
}
