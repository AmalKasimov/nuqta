"use client";
// Голосовой ввод браузера (Web Speech API). Нет поддержки — supported: false, кнопку микрофона не показываем.
import { useCallback, useEffect, useRef, useState } from "react";

type Rec = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type RecCtor = new () => Rec;

function ctor(): RecCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** onText получает распознанный текст (финальный кусок); язык — «ru-RU» / «uz-UZ». */
export function useDictation(lang: string, onText: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Rec | null>(null);
  const cb = useRef(onText);
  cb.current = onText;

  useEffect(() => setSupported(ctor() !== null), []);
  useEffect(() => () => rec.current?.abort(), []);

  const toggle = useCallback(() => {
    if (listening) return rec.current?.stop();
    const C = ctor();
    if (!C) return;
    const r = new C();
    r.lang = lang;
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => {
      let s = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i]!.isFinal) s += e.results[i]![0]!.transcript;
      if (s.trim()) cb.current(s.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  }, [lang, listening]);

  return { supported, listening, toggle };
}
