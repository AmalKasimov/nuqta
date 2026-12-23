"use client";
// Линия счёта поверх кадра. Концы тянутся пальцем, мышью или стрелками.
import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { useT } from "@nuqta/ui-kit";
import { ArrowRightIcon } from "@/components/icons";
import type { Line, Point } from "@/lib/vision/types";

const clamp = (v: number) => Math.min(0.98, Math.max(0.02, v));
const pct = (v: number) => `${v * 100}%`;

/** both — считаем в обе стороны, стрелка не нужна (прохожие рядом с дверью). */
export function CountLine({ line, ratio, label, both, onChange }: { line: Line; ratio: number; label: string; both?: boolean; onChange: (l: Line) => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const { a, b } = line;
  // «Туда» — вправо от направления a→b (lib/vision/counter.ts); угол считаем в пропорциях кадра.
  const angle = (Math.atan2(-(b.x - a.x) * ratio, b.y - a.y) * 180) / Math.PI;
  const move = (end: "a" | "b", p: Point) => {
    const next = { ...line, [end]: { x: clamp(p.x), y: clamp(p.y) } };
    // Линия-точка ничего не считает: концы не сводим.
    if (Math.hypot(next.a.x - next.b.x, next.a.y - next.b.y) > 0.08) onChange(next);
  };
  const drag = (end: "a" | "b") => (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = box.current!.getBoundingClientRect();
    move(end, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
  };
  const keys = (end: "a" | "b") => (e: KeyboardEvent) => {
    const d = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }[e.key];
    if (!d) return;
    e.preventDefault();
    move(end, { x: line[end].x + d[0]!, y: line[end].y + d[1]! });
  };
  return (
    <div ref={box} className="pointer-events-none absolute inset-0">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full">
        <line x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100} vectorEffect="non-scaling-stroke" stroke="var(--color-scrim)" strokeOpacity={0.35} strokeWidth={6} strokeLinecap="round" />
        <line x1={a.x * 100} y1={a.y * 100} x2={b.x * 100} y2={b.y * 100} vectorEffect="non-scaling-stroke" stroke="var(--color-on-accent)" strokeWidth={3} strokeLinecap="round" />
      </svg>
      <span
        className="pointer-events-none absolute flex h-7 items-center gap-1 whitespace-nowrap rounded-pill bg-surface px-2.5 text-[13px] font-medium"
        style={{ left: pct((a.x + b.x) / 2), top: pct((a.y + b.y) / 2), transform: "translate(-50%, -50%)" }}
      >
        {label}
        {!both && <ArrowRightIcon width={15} height={15} style={{ transform: `rotate(${angle}deg)` }} />}
      </span>
      {(["a", "b"] as const).map((end, i) => (
        <button
          key={end}
          type="button"
          aria-label={`${label}. ${t("platform.cam.lineEnd", { n: i + 1 })}`}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={drag(end)}
          onKeyDown={keys(end)}
          className="pointer-events-auto absolute flex size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-full active:cursor-grabbing"
          style={{ left: pct(line[end].x), top: pct(line[end].y) }}
        >
          <span className="size-5 rounded-full border-[3px] border-accent bg-surface" />
        </button>
      ))}
    </div>
  );
}
