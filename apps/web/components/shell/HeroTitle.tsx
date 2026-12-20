"use client";
import { useEffect, useState, type CSSProperties } from "react";

/** Вход заголовка проигрывается один раз за загрузку страницы (герой прячется при подсказках и возвращается без повтора). */
let played = false;

/** S1: заголовок; слова поднимаются по очереди (translateY + opacity, шаг 70 мс, CSS — стартует с первого кадра, до гидрации).
 *  accent — слово с переливом (кобальт → циан). Читалка видит обычный текст. prefers-reduced-motion: без движения (globals.css). */
export function HeroTitle({ text, accent, className = "" }: { text: string; accent?: string; className?: string }) {
  const [animate] = useState(() => !played);
  useEffect(() => {
    played = true;
  }, []);
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <h1 data-block="title" aria-label={text} className={className}>
      {words.map((w, i) => (
        <span key={`${w}-${i}`} aria-hidden="true">
          <span className={`${animate ? "nq-rise " : ""}inline-block${accent && w === accent ? " nq-ink-gradient" : ""}`} style={animate ? ({ "--nq-delay": `${120 + i * 70}ms` } as CSSProperties) : undefined}>
            {w}
          </span>
          {i < words.length - 1 ? " " : null}
        </span>
      ))}
    </h1>
  );
}
