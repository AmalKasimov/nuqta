"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { NuqtaApiError } from "@/lib/api";

export type LoadState<T> =
  | { status: "loading" }
  | { status: "ok"; data: T }
  | { status: "error"; kind: "offline" | "not_found" | "error"; message?: string };

/** Ошибка API → вид состояния экрана: нет сети, не найдено, прочее (message уже на языке). */
export function errorKind(e: unknown): { kind: "offline" | "not_found" | "error"; message?: string } {
  if (e instanceof NuqtaApiError) return { kind: e.status === 404 ? "not_found" : "error", message: e.message };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { kind: "offline" };
  if (e instanceof TypeError) return { kind: "offline" };
  return { kind: "error" };
}

/** Загрузка по ключу с «Повторить». Ответ устаревшего запроса отбрасывается. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]): LoadState<T> & { retry: () => void } {
  const [state, setState] = useState<LoadState<T>>({ status: "loading" });
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    fnRef.current().then(
      (data) => alive && setState({ status: "ok", data }),
      (e: unknown) => alive && setState({ status: "error", ...errorKind(e) }),
    );
    return () => {
      alive = false;
    };
  }, [...deps, nonce]);
  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { ...state, retry };
}
