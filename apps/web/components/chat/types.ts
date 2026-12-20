import type { Card, CardAction, ChatSlotsEvent, Slots } from "@nuqta/contracts";

export type ChatError = { code: string; message: string; retryAfterS?: number; offline?: boolean };

/** Сообщение ленты. Бот: текст копится из событий text, карточки — из card. */
export type ChatMsg = {
  id: string;
  role: "user" | "bot";
  text: string;
  cards: Card[];
  streaming?: boolean;
  /** Создано в этой вкладке (не из истории): крупную карточку показываем с начала. */
  live?: boolean;
  scripted?: boolean;
  error?: ChatError;
  /** Реплика бота в фазе интервью — крупный вопрос (размер решается при создании, без прыжков). */
  big?: boolean;
  /** Фото, которое прислал пользователь (object URL, только в этой вкладке). */
  image?: string;
};

export type SendInput = { message?: string; action?: CardAction; label?: string };
export type Progress = Pick<ChatSlotsEvent, "filled" | "total" | "phase">;
export type { Card, CardAction, Slots };
