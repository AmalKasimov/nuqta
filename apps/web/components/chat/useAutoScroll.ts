"use client";
import { useCallback, useEffect, useRef } from "react";

const NEAR = 140;
const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - NEAR;

/**
 * Один скролл на экран (документ). Лента растёт — держим низ, только если человек и так был у низа.
 * «Отлип» решают только жесты человека (колесо, тач, клавиши), а не наши же прокрутки.
 * Рост по ResizeObserver — прокрутка мгновенная (печать токенами без рывков); toBottom() — плавно, после отправки.
 */
export function useAutoScroll<T extends HTMLElement>() {
  const stick = useRef(true);
  const ro = useRef<ResizeObserver | null>(null);
  // Лента появляется не сразу (S1 без ленты) — наблюдаем через callback-ref.
  const ref = useCallback((el: T | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    ro.current = new ResizeObserver(() => {
      if (stick.current) window.scrollTo({ top: document.documentElement.scrollHeight });
    });
    ro.current.observe(el);
  }, []);
  useEffect(() => {
    let raf = 0;
    const onUser = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        stick.current = atBottom();
      });
    };
    const onScrollEnd = () => {
      if (!stick.current) stick.current = atBottom();
    };
    window.addEventListener("wheel", onUser, { passive: true });
    window.addEventListener("touchmove", onUser, { passive: true });
    window.addEventListener("keydown", onUser);
    window.addEventListener("scrollend", onScrollEnd);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("wheel", onUser);
      window.removeEventListener("touchmove", onUser);
      window.removeEventListener("keydown", onUser);
      window.removeEventListener("scrollend", onScrollEnd);
      ro.current?.disconnect();
    };
  }, []);
  const toBottom = useCallback(() => {
    stick.current = true;
    requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }));
  }, []);
  /** Пришла крупная карточка: показать её начало (под шапкой) и отпустить низ. */
  const reveal = useCallback((el: HTMLElement) => {
    stick.current = false;
    requestAnimationFrame(() => el.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, []);
  return { ref, toBottom, reveal };
}
