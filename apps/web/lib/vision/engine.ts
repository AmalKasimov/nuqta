"use client";
// Источники кадров с рамками. Local — видео в браузере (камера устройства или файл), детектор в воркере на этом же
// устройстве. Remote — уличная камера по ссылке: кадры и рамки присылает services/cv/serve.py, лица уже скрыты там.
import { decode } from "./decode";
import { Tracker } from "./tracker";
import type { Frame, Track } from "./types";

export type EngineInfo = { provider: "webgpu" | "wasm" | "server" };
export type EngineEvents = { onReady?: (i: EngineInfo) => void; onFrame: (f: Frame) => void; onError: (message: string) => void };
export interface Engine {
  stop(): void;
  setMinConf(v: number): void;
}

const MAX_SIDE = 1280;
const FRAME_MS = 33; // чаще 30 раз в секунду смысла нет: столько кадров у самой камеры, а телефон греется
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Один воркер на вкладку: модель грузится раз, дальше камеры переключаются мгновенно. */
type Reply = { data: Float32Array; n: number; ms: number };
class Detector {
  private worker = new Worker("/cv/detector.mjs", { type: "module" });
  private waiting = new Map<number, { ok: (r: Reply) => void; fail: (e: Error) => void }>();
  private next = 1;
  ready: Promise<"webgpu" | "wasm">;
  constructor() {
    this.ready = new Promise((ok, fail) => {
      this.worker.onmessage = (e: MessageEvent) => {
        const m = e.data as { type: string; id?: number; provider: "webgpu" | "wasm"; message: string } & Reply;
        if (m.type === "ready") return ok(m.provider);
        const w = m.id === undefined ? undefined : this.waiting.get(m.id);
        if (m.id !== undefined) this.waiting.delete(m.id);
        if (m.type === "result") w?.ok(m);
        else if (w) w.fail(new Error(m.message));
        else fail(new Error(m.message));
      };
      this.worker.onerror = (e) => {
        const err = new Error(e.message || "worker");
        fail(err);
        for (const w of this.waiting.values()) w.fail(err);
        this.waiting.clear();
      };
      this.worker.postMessage({ type: "init" });
    });
  }
  run(bitmap: ImageBitmap): Promise<Reply> {
    const id = this.next++;
    return new Promise((ok, fail) => {
      this.waiting.set(id, { ok, fail });
      this.worker.postMessage({ type: "run", id, bitmap }, [bitmap]);
    });
  }
  dispose() {
    this.worker.terminate();
  }
}
let shared: Detector | null = null;
function detector(): Detector {
  const d = (shared ??= new Detector());
  // Не загрузилось (нет сети) — следующая попытка начнёт с нового воркера.
  d.ready.catch(() => {
    if (shared === d) shared = null;
    d.dispose();
  });
  return d;
}

/** Часы кадра: у файла — его время (пауза и скорость учитываются сами), у камеры — реальное. */
export function startLocal(video: HTMLVideoElement, live: boolean, minConf: number, ev: EngineEvents): Engine {
  let alive = true;
  let conf = minConf;
  const hold = document.createElement("canvas");
  const ctx = hold.getContext("2d")!;
  const tracker = new Tracker();
  (async () => {
    const det = detector();
    const provider = await det.ready;
    if (!alive) return;
    ev.onReady?.({ provider });
    let last = -1;
    while (alive) {
      const t = live ? performance.now() / 1000 : video.currentTime;
      if (video.readyState < 2 || !video.videoWidth || t === last) {
        await pause(30);
        continue;
      }
      if (t < last) tracker.reset(); // перемотали назад
      last = t;
      const began = performance.now();
      const k = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
      if (hold.width !== w || hold.height !== h) {
        hold.width = w;
        hold.height = h;
      }
      ctx.drawImage(video, 0, 0, w, h);
      const r = await det.run(await createImageBitmap(hold));
      if (!alive) return;
      ev.onFrame({ image: hold, width: w, height: h, tracks: tracker.update(decode(r.data, r.n, w, h, conf), t), t, ms: r.ms });
      await pause(Math.max(0, FRAME_MS - (performance.now() - began)));
    }
  })().catch((e: unknown) => alive && ev.onError(e instanceof Error ? e.message : String(e)));
  return {
    stop() {
      alive = false;
    },
    setMinConf(v) {
      conf = v;
    },
  };
}

type Packet = { t: number; w: number; h: number; ms: number; tracks: Track[]; jpg: string };

export function startRemote(sourceId: string, minConf: number, ev: EngineEvents): Engine {
  let alive = true;
  let conf = minConf;
  let busy = false;
  let ready = false;
  const es = new EventSource(`/api/cv/sources/${encodeURIComponent(sourceId)}/stream`);
  es.addEventListener("frame", async (e) => {
    if (busy) return; // не успеваем рисовать — пропускаем кадр, а не копим задержку
    busy = true;
    try {
      const p = JSON.parse((e as MessageEvent<string>).data) as Packet;
      const bytes = Uint8Array.from(atob(p.jpg), (c) => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: "image/jpeg" }));
      if (!alive) return image.close();
      if (!ready) {
        ready = true;
        ev.onReady?.({ provider: "server" });
      }
      ev.onFrame({ image, width: p.w, height: p.h, tracks: p.tracks.filter((x) => x.conf >= conf), t: p.t, ms: p.ms });
      image.close();
    } finally {
      busy = false;
    }
  });
  es.addEventListener("fail", (e) => {
    es.close();
    if (alive) ev.onError((e as MessageEvent<string>).data);
  });
  es.onerror = () => {
    if (es.readyState === EventSource.CLOSED && alive) ev.onError("closed");
  };
  return {
    stop() {
      alive = false;
      es.close();
    },
    setMinConf(v) {
      conf = v;
    },
  };
}
