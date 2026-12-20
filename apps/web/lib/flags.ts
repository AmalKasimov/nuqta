// Флаги фич (amal-patch-02): всё новое из патча — за SALES_BOT. Выключен — поведение как на проде до патча.
// Сервер читает SALES_BOT, клиент — NEXT_PUBLIC_SALES_BOT (Next вшивает его при сборке).

/** Бот-продажник, тарифы в сумах, продление замера, бейдж аренды, живая камера. */
export function salesBotOn(env: Record<string, string | undefined> = process.env): boolean {
  return env.SALES_BOT === "1" || env.NEXT_PUBLIC_SALES_BOT === "1";
}

/** Для клиентских компонентов: обращение должно быть буквальным, иначе Next не подставит значение. */
export const SALES_BOT_CLIENT = process.env.NEXT_PUBLIC_SALES_BOT === "1";
