// Связка профиль ↔ интервью: формат из профиля засевает слоты нового чата, формат из интервью дописывается в пустой профиль.
import type { Slots } from "@nuqta/contracts";
import { loadProfile, saveProfile } from "@/lib/app/profile";

/** Новый главный чат: если формат уже известен из профиля — бот его не спрашивает (кроме режима арендодателя). */
export function seedSlotsFromProfile(slots: Slots): Slots {
  if (slots.format || slots.mode === "landlord") return slots;
  const format = loadProfile().format;
  return format ? { ...slots, format } : slots;
}

/** Интервью узнало формат — запоминаем в профиле, если там пусто (выбор пользователя не перетираем). */
export function rememberFormat(slots: Slots) {
  if (slots.format && !loadProfile().format) saveProfile({ format: slots.format });
}
