import type { ComponentProps } from "react";

/** Пропсы нативной кнопки без тех, что конфликтуют с motion.button. */
export type MotionButtonBase = Omit<ComponentProps<"button">, "ref" | "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd">;
