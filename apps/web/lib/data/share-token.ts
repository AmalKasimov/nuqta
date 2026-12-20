import { randomBytes } from "node:crypto";

/** Токен публичной ссылки паспорта: 128 бит, base64url (22 символа). Старые 8-символьные токены продолжают открываться (поиск по равенству). */
export function newShareToken(): string {
  return randomBytes(16).toString("base64url");
}
