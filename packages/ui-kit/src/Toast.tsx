"use client";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cx } from "./cn";
import { ease } from "./motion";
import { useReducedMotion } from "./useReducedMotion";

export interface ToastItem {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastApi {
  /** Показать тост на ms миллисекунд (по умолчанию 4 с). Новый тост заменяет текущий. */
  show: (toast: Omit<ToastItem, "id">, ms?: number) => void;
}

const ToastCtx = createContext<ToastApi>({ show() {} });

export function useToast(): ToastApi {
  return useContext(ToastCtx);
}

/** Держит один тост над полем ввода и объявляет его экранному диктору. */
export function ToastProvider({ children, className }: { children: ReactNode; className?: string }) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const still = useReducedMotion();

  const api = useMemo<ToastApi>(
    () => ({
      show(next, ms = 4000) {
        if (hideTimer.current) clearTimeout(hideTimer.current);
        setToast({ ...next, id: Date.now() });
        hideTimer.current = setTimeout(() => setToast(null), ms);
      },
    }),
    [],
  );

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [],
  );

  const runAction = (item: ToastItem) => {
    item.onAction?.();
    setToast(null);
  };

  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div role="status" aria-live="polite" className={cx("pointer-events-none fixed inset-x-0 bottom-28 z-50 flex justify-center px-5", className)}>
        <AnimatePresence>
          {toast ? (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: still ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: ease.out }}
              className="pointer-events-auto flex max-w-full items-center gap-4 rounded-pill bg-ink py-3 pl-5 pr-3 text-[15px] text-bg"
            >
              <span>{toast.message}</span>
              {toast.actionLabel ? (
                <button type="button" className="rounded-pill px-3 py-1 font-medium text-accent-on-dark" onClick={() => runAction(toast)}>
                  {toast.actionLabel}
                </button>
              ) : null}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
