"use client";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { animate, motion, useDragControls, useMotionValue, useTransform, type PanInfo } from "motion/react";
import { spring, useReducedMotion, useT } from "@nuqta/ui-kit";

export type Snap = "peek" | "half" | "full";

export interface BottomSheetProps {
  snap: Snap;
  onSnapChange: (s: Snap) => void;
  children: ReactNode;
  /** Контент, видимый в peek (заголовок места). */
  header?: ReactNode;
  peekHeight?: number;
  /** Верхний отступ в full. */
  topGap?: number;
  /** Макс. затемнение фона в full (0–1). */
  scrimMax?: number;
  /** Широкий экран (≥1024): шторка колонкой слева, а не по центру поверх карты. */
  side?: boolean;
}

/** Ширина боковой шторки на десктопе (px) — карта сдвигает центр вправо на неё. */
export const SIDE_SHEET_W = 420;

/**
 * Шторка peek/half/full. Свайп за ручку и шапку, инерция (проекция скорости), пружина прерываемая:
 * новый жест останавливает анимацию. Затемнение синхронно с позицией (docs/10 §A.9).
 * Внутренний скролл включается только в full.
 */
export function BottomSheet({ snap, onSnapChange, children, header, peekHeight = 148, topGap = 56, scrimMax = 0.32, side = false }: BottomSheetProps) {
  const t = useT();
  const reduced = useReducedMotion();
  const [vh, setVh] = useState(800);
  useLayoutEffect(() => {
    const read = () => setVh(window.innerHeight);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);

  const fullVisible = vh - topGap;
  const visible: Record<Snap, number> = { peek: peekHeight, half: Math.round(vh * 0.5), full: fullVisible };
  // y: смещение вниз от полностью раскрытого состояния.
  const yFor = (s: Snap) => fullVisible - visible[s];
  const y = useMotionValue(yFor(snap));
  // Пружина в full перелетает вверх и шторка заезжала под фильтры и «назад» (QA 20.12): выше full не поднимается.
  useEffect(() => y.on("change", (v) => v < 0 && y.set(0)), [y]);
  const controls = useDragControls();
  const anim = useRef<ReturnType<typeof animate> | null>(null);
  const snapRef = useRef(snap);

  const goTo = (s: Snap, velocity = 0) => {
    anim.current?.stop();
    const target = fullVisible - visible[s];
    anim.current = reduced ? animate(y, target, { duration: 0 }) : animate(y, target, { ...spring.sheet, velocity });
  };

  useEffect(() => {
    snapRef.current = snap;
    goTo(snap);
  }, [snap, vh, reduced]);

  // Затемнение: 0 в peek, scrimMax в full, линейно по позиции.
  const scrimOpacity = useTransform(y, (v) => {
    const peekY = fullVisible - visible.peek;
    return Math.max(0, Math.min(1, (peekY - v) / Math.max(1, peekY))) * scrimMax;
  });

  const onDragEnd = (_: PointerEvent, info: PanInfo) => {
    // Проекция: куда сшторка «долетит» по инерции, ближайшая точка привязки выигрывает.
    const projected = y.get() + info.velocity.y * 0.2;
    const order: Snap[] = ["full", "half", "peek"];
    let best: Snap = order[0] ?? "peek";
    for (const s of order) if (Math.abs(yFor(s) - projected) < Math.abs(yFor(best) - projected)) best = s;
    goTo(best, info.velocity.y);
    if (best !== snapRef.current) onSnapChange(best);
  };

  const cycle = () => onSnapChange(snap === "peek" ? "half" : snap === "half" ? "full" : "peek");

  return (
    <>
      {!side && <motion.div aria-hidden="true" className="pointer-events-none fixed inset-0 z-30 bg-scrim" style={{ opacity: scrimOpacity }} />}
      <motion.section
        role="dialog"
        aria-modal="false"
        aria-label={t("sheet.handle")}
        drag="y"
        dragControls={controls}
        dragListener={false}
        dragMomentum={false}
        dragElastic={0.06}
        dragConstraints={{ top: 0, bottom: yFor("peek") }}
        onDragStart={() => anim.current?.stop()}
        onDragEnd={onDragEnd}
        style={{ y, height: fullVisible, ...(side ? { width: SIDE_SHEET_W } : {}) }}
        className={`fixed bottom-0 z-40 flex flex-col rounded-t-card ${side ? "left-[calc(var(--nav-w)+var(--screen-pad))]" : "inset-x-0 mx-auto w-full max-w-[560px]"} bg-surface shadow-[0_-8px_32px_color-mix(in_srgb,var(--color-ink)_10%,transparent)] will-change-transform`}
      >
        <div className="shrink-0 touch-none select-none" onPointerDown={(e) => controls.start(e)}>
          <button type="button" onClick={cycle} aria-label={t("sheet.handle")} className="mx-auto flex h-6 w-full items-center justify-center">
            <span className="h-1 w-9 rounded-full bg-bar" />
          </button>
          {header && <div className="px-[var(--screen-pad)] pb-3">{header}</div>}
        </div>
        <div
          className={`min-h-0 flex-1 px-[var(--screen-pad)] pb-8 ${snap === "full" ? "overflow-y-auto overscroll-contain" : "overflow-hidden"}`}
        >
          {children}
        </div>
      </motion.section>
    </>
  );
}
