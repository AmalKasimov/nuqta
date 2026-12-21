export type Locale = "ru" | "uz" | "en";
export type Messages = { [key: string]: string | Messages };

type Params = Record<string, string | number>;

function lookup(messages: Messages, path: string): string | undefined {
  const node = path.split(".").reduce<string | Messages | undefined>(
    (acc, part) => (acc && typeof acc === "object" ? acc[part] : undefined),
    messages,
  );
  return typeof node === "string" ? node : undefined;
}

/** Текст по ключу «a.b.c» с подстановкой {name}. Нет ключа — возвращает сам ключ. */
export function translate(messages: Messages, key: string, params?: Params): string {
  const text = lookup(messages, key);
  if (text === undefined) return key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(params, name) ? String(params[name]) : whole));
}
