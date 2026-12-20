// Демо-запись для «Камеры сейчас» (docs/13 §3): кадры боксов, интерполяция и счёт пересечений линии.
// Счётчик на экране выводится только отсюда — из того, как боксы пересекают линию, без зашитых чисел.
import { z } from "zod";

export const BoxKind = z.enum(["person", "car"]);
export type BoxKind = z.infer<typeof BoxKind>;

const Box = z.object({ id: z.number().int().optional(), x: z.number(), y: z.number(), w: z.number(), h: z.number(), kind: BoxKind });
export type Box = z.infer<typeof Box>;
const Frame = z.object({ t: z.number().nonnegative(), boxes: z.array(Box) });

/** Файл: либо голый массив кадров (`[{t, boxes}]`, docs/13), либо объект с метаданными и `frames`. */
const ClipFile = z.union([
  z.array(Frame),
  z.object({
    demo: z.boolean().optional(),
    source: z.string().optional(),
    /** Путь к уже заблюренному ролику в public/ — только если он реально лежит рядом. */
    video: z.string().startsWith("/").optional(),
    duration: z.number().positive().optional(),
    line: z.object({ x: z.number().min(0).max(1) }).optional(),
    frames: z.array(Frame),
  }),
]);

export interface Clip {
  demo: boolean;
  /** Длина цикла, с. */
  duration: number;
  /** Вертикальная линия подсчёта, доля ширины кадра. */
  lineX: number;
  /** Заблюренный ролик под рамками; нет — режим «схема». */
  video?: string;
  frames: { t: number; boxes: Box[] }[];
}

export interface Crossing {
  /** Момент пересечения внутри цикла, с (0 < t ≤ duration). */
  t: number;
  kind: BoxKind;
  id: number;
}

export type Counts = Record<BoxKind, number>;

const DEFAULT_LINE_X = 0.5;
/** Скачок центра больше этой доли кадра между соседними кадрами — не движение, а новый трек (шов записи). */
const MAX_JUMP = 0.3;

export function parseClip(raw: unknown): Clip {
  const data = ClipFile.parse(raw);
  const frames = [...(Array.isArray(data) ? data : data.frames)].sort((a, b) => a.t - b.t);
  if (frames.length < 2) throw new Error("live clip: need at least 2 frames");
  const meta: { demo?: boolean; duration?: number; line?: { x: number }; video?: string } = Array.isArray(data) ? {} : data;
  const last = frames[frames.length - 1]!.t;
  const step = last / (frames.length - 1);
  return {
    // Без явного demo: false считаем запись демонстрационной — подпись «демо-запись» лучше лишней, чем пропущенной.
    demo: meta.demo ?? true,
    duration: meta.duration ?? last + step,
    lineX: meta.line?.x ?? DEFAULT_LINE_X,
    frames,
    ...(meta.video ? { video: meta.video } : {}),
  };
}

const centerX = (b: Box) => b.x + b.w / 2;

/**
 * Пересечения линии подсчёта за один цикл. Трек — по `id` между соседними кадрами (последний → первый
 * тоже: запись зациклена). Боксы без id и скачки через полкадра не считаются: без трека пересечение не доказать.
 */
export function crossings(clip: Clip): Crossing[] {
  const out: Crossing[] = [];
  const n = clip.frames.length;
  for (let k = 0; k < n; k++) {
    const a = clip.frames[k]!;
    const wrap = k === n - 1;
    const b = clip.frames[wrap ? 0 : k + 1]!;
    const next = new Map<number, Box>();
    for (const box of b.boxes) if (box.id !== undefined) next.set(box.id, box);
    for (const box of a.boxes) {
      if (box.id === undefined) continue;
      const nb = next.get(box.id);
      if (!nb || Math.abs(centerX(nb) - centerX(box)) > MAX_JUMP) continue;
      const before = centerX(box) - clip.lineX;
      const after = centerX(nb) - clip.lineX;
      if (before < 0 !== after < 0) out.push({ t: wrap ? clip.duration : b.t, kind: box.kind, id: box.id });
    }
  }
  return out.sort((x, y) => x.t - y.t);
}

/** Сколько людей и машин прошло линию за `elapsed` секунд просмотра с начала цикла. */
export function countAt(events: Crossing[], duration: number, elapsed: number): Counts {
  const c: Counts = { person: 0, car: 0 };
  if (elapsed <= 0) return c;
  const loops = Math.floor(elapsed / duration);
  const rest = elapsed - loops * duration;
  for (const e of events) c[e.kind] += loops + (e.t <= rest ? 1 : 0);
  return c;
}

/** Боксы в момент t (секунды, по модулю цикла): линейно между соседними кадрами по id. */
export function boxesAt(clip: Clip, time: number): Box[] {
  const { frames, duration } = clip;
  const t = ((time % duration) + duration) % duration;
  let k = frames.length - 1;
  for (let i = 0; i < frames.length - 1; i++) {
    if (frames[i + 1]!.t > t) {
      k = i;
      break;
    }
  }
  const a = frames[k]!;
  const wrap = k === frames.length - 1;
  const b = frames[wrap ? 0 : k + 1]!;
  const span = (wrap ? duration : b.t) - a.t;
  const f = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 0;
  const next = new Map<number, Box>();
  for (const box of b.boxes) if (box.id !== undefined) next.set(box.id, box);
  return a.boxes.map((box) => {
    const nb = box.id !== undefined ? next.get(box.id) : undefined;
    if (!nb || Math.abs(centerX(nb) - centerX(box)) > MAX_JUMP) return box;
    return { ...box, x: box.x + (nb.x - box.x) * f, y: box.y + (nb.y - box.y) * f, w: box.w + (nb.w - box.w) * f, h: box.h + (nb.h - box.h) * f };
  });
}

/** Время последнего пересечения трека в цикле — для короткой подсветки бокса на линии. */
export function crossingTimes(events: Crossing[]): Map<number, number> {
  const m = new Map<number, number>();
  for (const e of events) m.set(e.id, e.t);
  return m;
}
