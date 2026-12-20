// Движение Nuqta (docs/10 §A): анимируем только transform и opacity, пружины прерываемы.

/** Кривые cubic-bezier. */
export const ease = {
  out: [0.23, 1, 0.32, 1] as const,
  quart: [0.25, 1, 0.5, 1] as const,
  inOut: [0.77, 0, 0.175, 1] as const,
  fade: [0.33, 0, 0.2, 1] as const,
};

/** Длительности, секунды. */
export const dur = { press: 0.12, morph: 0.15, enter: 0.24, chart: 0.5, fade: 0.2 } as const;

export const spring = {
  snappy: { type: "spring", stiffness: 520, damping: 38, mass: 0.8 },
  sheet: { type: "spring", stiffness: 380, damping: 36, mass: 0.9 },
  indicator: { type: "spring", stiffness: 500, damping: 40 },
} as const;

/** Отклик на нажатие для motion-элементов: лёгкое сжатие до 0.97. */
export const press = { whileTap: { scale: 0.97 }, transition: { duration: dur.press, ease: ease.out } } as const;

/** Шаг каскадного появления карточек, мс. */
export const STAGGER_MS = 35;
