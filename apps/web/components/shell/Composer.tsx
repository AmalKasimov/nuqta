"use client";
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { motion } from "motion/react";
import { ease, press, useLocale, useReducedMotion, useT, useToast, cx } from "@nuqta/ui-kit";
import { ArrowUpIcon, MicIcon, PlusIcon } from "../icons";
import { useKeyboardInset } from "./useKeyboardInset";
import { useDictation } from "./useDictation";

export interface ComposerProps {
  placeholder?: string;
  value?: string;
  onChange?: (v: string) => void;
  onSubmit?: (v: string) => void;
  onAdd?: () => void;
  onMic?: () => void;
  onFocusChange?: (focused: boolean) => void;
  disabled?: boolean;
  /** Фиксировать у низа экрана и липнуть к клавиатуре (по умолчанию да). */
  dock?: boolean;
  className?: string;
}

const LINE = 24;
const MAX_ROWS = 4;
const PAD_Y = 16; // py-2 у textarea
const MORPH = 0.15; // морф микрофон ↔ стрелка, 150 мс

/**
 * Одно поле ввода на всё приложение. «+», авто-рост до 4 строк, микрофон морфом в коралловую стрелку,
 * кольцо при фокусе. Высота одной строки везде 60.
 */
export function Composer({ placeholder, value: controlled, onChange, onSubmit, onAdd, onMic, onFocusChange, disabled, dock = true, className }: ComposerProps) {
  const t = useT();
  const reduced = useReducedMotion();
  const [inner, setInner] = useState("");
  const value = controlled ?? inner;
  const [focused, setFocused] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const dockRef = useKeyboardInset<HTMLDivElement>();
  const hasText = value.trim().length > 0;
  const locale = useLocale();
  const toast = useToast();
  const dictation = useDictation(
    locale === "uz" ? "uz-UZ" : locale === "en" ? "en-US" : "ru-RU",
    (text) => set(value.trim() ? `${value.trim()} ${text}` : text),
    (e) => toast.show({ message: t(e === "denied" ? "shell.composer.micDenied" : "shell.composer.micFailed") }),
  );
  // Микрофон: свой обработчик или голосовой ввод браузера; нет ни того ни другого — только стрелка отправки.
  const micAvailable = Boolean(onMic) || dictation.supported;
  const showMic = !hasText && micAvailable;

  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, LINE * MAX_ROWS + PAD_Y)}px`;
  }, [value]);

  const set = (v: string) => {
    if (controlled === undefined) setInner(v);
    onChange?.(v);
  };
  const submit = () => {
    if (!hasText || disabled) return;
    onSubmit?.(value.trim());
    set("");
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };
  const fade = (on: boolean) => ({
    animate: { opacity: on ? 1 : 0, scale: on ? 1 : 0.8 },
    initial: false,
    transition: reduced ? { duration: 0 } : { duration: MORPH, ease: ease.out },
  });

  const field = (
    <div
      data-block="composer"
      className={cx(
        "relative flex items-end gap-1 rounded-card bg-surface p-2.5 transition-shadow duration-200",
        focused ? "shadow-[0_0_0_1.5px_var(--color-accent)]" : "shadow-[0_0_0_1px_var(--color-line)]",
        className,
      )}
    >
      {onAdd && (
        <button
          type="button"
          aria-label={t("shell.composer.add")}
          data-composer-add=""
          onClick={onAdd}
          className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-sunken text-ink active:scale-[0.97]"
        >
          <PlusIcon />
        </button>
      )}
      <textarea
        ref={ta}
        rows={1}
        value={value}
        disabled={disabled}
        aria-label={t("shell.composer.label")}
        placeholder={placeholder}
        onChange={(e) => set(e.target.value)}
        onKeyDown={onKey}
        onFocus={() => {
          setFocused(true);
          onFocusChange?.(true);
        }}
        onBlur={() => {
          setFocused(false);
          onFocusChange?.(false);
        }}
        enterKeyHint="send"
        className="min-h-10 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-[16px] leading-6 text-ink caret-accent outline-none placeholder:text-ink-3"
      />
      <motion.button
        type="button"
        aria-label={showMic ? t("shell.composer.mic") : t("shell.composer.send")}
        aria-pressed={showMic ? dictation.listening : undefined}
        onClick={showMic ? (onMic ?? dictation.toggle) : submit}
        disabled={disabled || (!showMic && !hasText)}
        className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-pill text-ink"
        {...press}
      >
        <span aria-hidden="true" className="absolute inset-0 rounded-pill bg-sunken" />
        <motion.span aria-hidden="true" className="absolute inset-0 rounded-pill bg-accent" initial={false} animate={{ opacity: hasText || dictation.listening ? 1 : 0 }} transition={{ duration: reduced ? 0 : MORPH }} />
        {dictation.listening && !reduced && (
          <motion.span aria-hidden="true" className="absolute inset-0 rounded-pill bg-accent" initial={{ opacity: 0.5, scale: 1 }} animate={{ opacity: 0, scale: 1.6 }} transition={{ duration: 1, repeat: Infinity, ease: ease.out }} />
        )}
        <motion.span className={cx("absolute", dictation.listening && "text-on-accent")} {...fade(showMic)}>
          <MicIcon />
        </motion.span>
        <motion.span className={cx("absolute", hasText ? "text-on-accent" : "text-ink-3")} {...fade(!showMic)}>
          <ArrowUpIcon />
        </motion.span>
      </motion.button>
    </div>
  );

  if (!dock) return field;
  return (
    <div ref={dockRef} className="fixed left-[var(--nav-w)] right-0 bottom-0 z-20 will-change-transform">
      <div className="mx-auto w-full max-w-[560px] px-[var(--screen-pad)] pb-[max(16px,env(safe-area-inset-bottom))]">{field}</div>
    </div>
  );
}
