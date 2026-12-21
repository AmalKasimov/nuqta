// Разбор выхода YOLO [1, 84, N]: 4 координаты (cx, cy, w, h в пикселях входа) + 80 классов COCO → рамки в долях кадра.
import type { Box, Detection, Kind } from "./types";

/** Размер входа модели: у точной и быстрой он разный (public/cv/detector.mjs). */
export type Input = { w: number; h: number };
/** Нижний порог: слабые рамки нужны трекеру, чтобы не терять полузакрытых людей. */
export const LOW_CONF = 0.1;
/** Индексы COCO, как в services/cv/nuqta_cv/detect.py. */
const COCO: readonly [number, Kind][] = [[0, "person"], [1, "bike"], [2, "car"], [3, "moto"], [5, "bus"], [7, "truck"]];

/** Кадр вписан во вход модели с полями (letterbox). */
export type Fit = { scale: number; padX: number; padY: number };
export function fitInput(w: number, h: number, input: Input): Fit {
  const scale = Math.min(input.w / w, input.h / h);
  return { scale, padX: (input.w - w * scale) / 2, padY: (input.h - h * scale) / 2 };
}

export function iou(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const inter = w * h;
  return inter / (a.w * a.h + b.w * b.h - inter);
}

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** Люди в группе сильно перекрываются: при 0,5 соседа вычёркивало бы как дубль. */
const NMS_IOU = 0.6;

export function decode(out: Float32Array, n: number, frameW: number, frameH: number, input: Input, minConf = LOW_CONF): Detection[] {
  const { scale, padX, padY } = fitInput(frameW, frameH, input);
  const found: Detection[] = [];
  for (let i = 0; i < n; i++) {
    let conf = 0;
    let kind: Kind = "person";
    for (const [c, k] of COCO) {
      const p = out[(4 + c) * n + i]!;
      if (p > conf) {
        conf = p;
        kind = k;
      }
    }
    if (conf < minConf) continue;
    const cx = out[i]!, cy = out[n + i]!, bw = out[2 * n + i]!, bh = out[3 * n + i]!;
    const x1 = clamp((cx - bw / 2 - padX) / scale / frameW), x2 = clamp((cx + bw / 2 - padX) / scale / frameW);
    const y1 = clamp((cy - bh / 2 - padY) / scale / frameH), y2 = clamp((cy + bh / 2 - padY) / scale / frameH);
    if (x2 > x1 && y2 > y1) found.push({ kind, conf, x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
  }
  return dedupe(found);
}

/** Одна машина бывает обведена дважды: целиком и до столба или дерева. Высота у рамок почти одна, меньшая внутри большей. */
function nested(a: Box, b: Box): boolean {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return false;
  return (w * h) / Math.min(a.w * a.h, b.w * b.h) > 0.85 && Math.min(a.h, b.h) / Math.max(a.h, b.h) > 0.75;
}

/** NMS внутри «люди» и «транспорт»: одна машина не должна стать легковой и грузовиком сразу. Людей в группе не склеиваем. */
export function dedupe(found: Detection[]): Detection[] {
  const keep: Detection[] = [];
  for (const d of [...found].sort((a, b) => b.conf - a.conf)) {
    const person = d.kind === "person";
    if (!keep.some((k) => (k.kind === "person") === person && (iou(k, d) > NMS_IOU || (!person && nested(k, d))))) keep.push(d);
  }
  return keep;
}
