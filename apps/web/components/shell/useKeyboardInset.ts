"use client";
import { useEffect, useRef } from "react";

/**
 * Прилипание к клавиатуре без прыжка: считаем перекрытие по visualViewport и двигаем контейнер transform'ом
 * (без ре-рендера React). В Chrome с interactive-widget=resizes-content перекрытие = 0, работает iOS Safari.
 */
export function useKeyboardInset<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      if (ref.current) ref.current.style.transform = inset ? `translate3d(0, ${-inset}px, 0)` : "";
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(apply);
    };
    vv.addEventListener("resize", schedule);
    vv.addEventListener("scroll", schedule);
    apply();
    return () => {
      vv.removeEventListener("resize", schedule);
      vv.removeEventListener("scroll", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  return ref;
}
