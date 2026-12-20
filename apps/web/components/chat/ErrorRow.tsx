"use client";
import { useEffect, useState } from "react";
import { Button, useT } from "@nuqta/ui-kit";
import type { ChatError } from "./types";

/** Ошибка ответа: текст API (уже на языке) или наш; «Повторить», при 429 — после Retry-After. */
export function ErrorRow({ error, onRetry }: { error: ChatError; onRetry: () => void }) {
  const t = useT();
  const [left, setLeft] = useState(error.retryAfterS ?? 0);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  const text = error.message || (error.offline ? t("chat.error.offline") : error.code === "stream_cut" ? t("chat.error.stream") : t("chat.error.generic"));
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-row bg-danger-soft px-4 py-3">
      <p className="text-[15px] text-danger">{text}</p>
      <Button variant="dark" size="sm" disabled={left > 0} onClick={onRetry}>
        {left > 0 ? t("chat.error.retryIn", { s: left }) : t("ui.retry")}
      </Button>
    </div>
  );
}
