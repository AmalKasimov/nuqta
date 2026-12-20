"use client";
import { useReducedMotion as useMotionPreference } from "motion/react";

/** true, если в системе включено «уменьшить движение». */
export function useReducedMotion(): boolean {
  return Boolean(useMotionPreference());
}
