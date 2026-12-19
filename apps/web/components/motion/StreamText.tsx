"use client";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@nuqta/ui-kit";

export interface StreamTextProps {
  text: string;
  /**
   * stream: текст растёт снаружи (SSE токенами), каретка идёт, пока streaming=true.
   * typewriter: весь текст известен, печатаем с cps символов в секунду (демо-режим, та же скорость).
   */
  mode?: "stream" | "typewriter";
  streaming?: boolean;
  cps?: number;
  onDone?: () => void;
  className?: string;
}

/**
 * Печать текста бота. Высота пузыря не прыгает: в typewriter полный текст лежит невидимым слоем и держит
 * высоту, в stream зарезервирована одна строка. Каретка коралловая. Reduced motion: текст сразу, без каретки.
 */
export function StreamText({ text, mode = "typewriter", streaming = false, cps = 60, onDone, className = "" }: StreamTextProps) {
  const reduced = useReducedMotion();
  const [count, setCount] = useState(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    if (mode !== "typewriter") return;
    if (reduced) {
      setCount(text.length);
      doneRef.current?.();
      return;
    }
    setCount(0);
    const start = performance.now();
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      const n = Math.min(text.length, Math.floor(((now - start) / 1000) * cps));
      if (n !== last) {
        last = n;
        setCount(n);
      }
      if (n < text.length) raf = requestAnimationFrame(tick);
      else doneRef.current?.();
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text, mode, cps, reduced]);

  if (mode === "stream") {
    return (
      <span className={`block min-h-[1.4em] whitespace-pre-wrap ${className}`}>
        {text}
        {streaming && !reduced && <span className="nq-caret" aria-hidden="true" />}
      </span>
    );
  }
  const typing = !reduced && count < text.length;
  return (
    <span className={`relative block whitespace-pre-wrap ${className}`}>
      <span aria-hidden="true" className="invisible">
        {text}
      </span>
      <span className="absolute inset-0" aria-hidden="true">
        {text.slice(0, count)}
        {typing && <span className="nq-caret" />}
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
