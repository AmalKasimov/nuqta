"use client";
// Вырезает машину (или человека) из кадра и спрашивает у воркера марку (или возраст). По одной за раз: не успел — кадр пропускаем, а не копим.
import type { Frame, Track } from "./types";

export type Answer = { best: number; conf: number; share: Float32Array };
export type CarState = "off" | "loading" | "on" | "failed";
export const CAR_SIDE = 224;
/** Кого спросить и куда записать ответ. */
type Book = { next(tracks: Track[], W: number, H: number, t: number): Track | null };

/** Машина целиком на серых полях, RGB 0–1 — так же, как при обучении (car_net.py prepare). */
export function carInput(ctx: OffscreenCanvasRenderingContext2D, image: CanvasImageSource, x: number, y: number, w: number, h: number): Float32Array {
  const k = CAR_SIDE / Math.max(w, h);
  const dw = Math.max(1, Math.round(w * k)), dh = Math.max(1, Math.round(h * k));
  ctx.fillStyle = "rgb(114,114,114)"; // tokens-ok: поля входа модели, не интерфейс
  ctx.fillRect(0, 0, CAR_SIDE, CAR_SIDE);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, x, y, w, h, Math.floor((CAR_SIDE - dw) / 2), Math.floor((CAR_SIDE - dh) / 2), dw, dh);
  const px = ctx.getImageData(0, 0, CAR_SIDE, CAR_SIDE).data, n = CAR_SIDE * CAR_SIDE;
  const out = new Float32Array(3 * n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    out[i] = px[j]! / 255;
    out[n + i] = px[j + 1]! / 255;
    out[2 * n + i] = px[j + 2]! / 255;
  }
  return out;
}

export class CropReader<B extends Book> {
  private worker = new Worker("/cv/cars.mjs", { type: "module" });
  private ctx = new OffscreenCanvas(CAR_SIDE, CAR_SIDE).getContext("2d", { willReadFrequently: true })!;
  private asked: { id: number; h: number; book: B } | null = null;
  private ready = false;

  constructor(model: "cars" | "age", onState: (s: CarState) => void, onAnswer: (book: B, id: number, a: Answer, h: number) => void) {
    const fail = () => {
      this.stop();
      onState("failed");
    };
    this.worker.onmessage = (e: MessageEvent<{ type: string } & Answer>) => {
      if (e.data.type === "ready") {
        this.ready = true;
        onState("on");
      } else if (e.data.type === "result") {
        if (this.asked) onAnswer(this.asked.book, this.asked.id, e.data, this.asked.h);
        this.asked = null;
      } else fail();
    };
    this.worker.onerror = fail;
    onState("loading");
    this.worker.postMessage({ type: "init", model });
  }

  /** Вызывать сразу на кадре: картинка в нём общая и на следующем уже другая. */
  look(f: Frame, book: B) {
    if (!this.ready || this.asked) return;
    const c: Track | null = book.next(f.tracks, f.width, f.height, f.t);
    if (!c) return;
    const h = c.h * f.height;
    const input = carInput(this.ctx, f.image, c.x * f.width, c.y * f.height, c.w * f.width, h);
    this.asked = { id: c.id, h, book };
    this.worker.postMessage({ type: "car", input }, [input.buffer]);
  }

  stop() {
    this.ready = false;
    this.worker.terminate();
  }
}
