// Общие типы живого распознавания. Координаты — доли кадра 0–1: одинаковы для браузера и для services/cv/serve.py.
export const KINDS = ["person", "bike", "car", "moto", "bus", "truck"] as const;
export type Kind = (typeof KINDS)[number];
export type Group = "person" | "vehicle";
export const groupOf = (k: Kind): Group => (k === "person" ? "person" : "vehicle");

export type Box = { x: number; y: number; w: number; h: number };
export type Detection = Box & { kind: Kind; conf: number };
export type Track = Detection & { id: number };
export type Point = { x: number; y: number };
/** door — линия на пороге: за ней человек сразу скрывается в помещении, полоса у линии уже (counter.ts). */
export type Line = { a: Point; b: Point; door?: boolean };

/** Один обработанный кадр: картинка и рамки сняты с одного момента, поэтому рамки не отстают от людей. */
/** found — все найденные рамки, и ещё не подтверждённые: лица скрываем у всех сразу, а не только у треков. */
export type Frame = { image: CanvasImageSource; width: number; height: number; tracks: Track[]; found: Detection[]; t: number; ms: number };
