"use client";
import { createContext, useContext } from "react";
import type { CardAction } from "@nuqta/contracts";

export type ChatActionsApi = {
  /** Кнопка карточки: навигация или отправка action в чат. label — пузырь пользователя. */
  onAction: (action: CardAction, label?: string) => void;
  /** Идёт ответ: кнопки, отправляющие в чат, неактивны. */
  busy: boolean;
  /** Чат места: тред открывается не из него. */
  inThread?: boolean;
};
const Ctx = createContext<ChatActionsApi>({ onAction: () => {}, busy: false });
export const ChatActionsProvider = Ctx.Provider;
export const useChatActions = () => useContext(Ctx);
