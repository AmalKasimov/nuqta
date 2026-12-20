"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { IconButton, ease, useReducedMotion, useT } from "@nuqta/ui-kit";
import { CloseIcon } from "../icons";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  /** Заголовок строкой в шапке. Без него шапки нет: крестик поверх, верх панели отдаётся контенту (сайдбар рисует свой логотип). */
  title?: string;
  children: ReactNode;
  /** Контент сам раскладывает высоту (фиксированный верх/низ, скролл внутри) — панель не прокручивается целиком. */
  fill?: boolean;
}

/** Каркас сайдбара: слева, 86% ширины до 340, скрим, Esc, свайп влево закрывает, фокус возвращается на кнопку меню. */
export function Drawer({ open, onClose, title, children, fill = false }: DrawerProps) {
  const t = useT();
  const reduced = useReducedMotion();
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      (opener.current as HTMLElement | null)?.focus?.();
    };
  }, [open, onClose]);

  const onDragEnd = (_: PointerEvent, info: PanInfo) => {
    if (info.offset.x < -80 || info.velocity.x < -400) onClose();
  };
  const dur = reduced ? 0 : 0.26;
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <motion.div
            className="absolute inset-0 bg-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.32 }}
            exit={{ opacity: 0 }}
            transition={{ duration: dur, ease: ease.out }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            aria-label={title ?? t("drawer.title")}
            tabIndex={-1}
            drag="x"
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0.4, right: 0 }}
            onDragEnd={onDragEnd}
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ duration: dur, ease: ease.out }}
            className="absolute inset-y-0 left-0 flex w-[86%] max-w-[340px] flex-col bg-bg outline-none"
          >
            {title ? (
              <div className="flex h-14 shrink-0 items-center justify-between px-[var(--screen-pad)]">
                <h2 className="text-[20px] font-medium">{title}</h2>
                <IconButton icon={<CloseIcon />} label={t("drawer.close")} onClick={onClose} className="-mr-2.5" />
              </div>
            ) : (
              <IconButton icon={<CloseIcon />} label={t("drawer.close")} onClick={onClose} className="absolute right-[var(--screen-pad)] top-11 z-10 -mr-2.5" />
            )}
            {fill ? (
              <div className="flex min-h-0 flex-1 flex-col">{children}</div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[var(--screen-pad)] pb-6">{children}</div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
