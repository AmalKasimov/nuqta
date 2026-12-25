"use client";
// Источники кадров с рамками. Local — видео в браузере (камера устройства или файл), детектор в воркере на этом же
// устройстве. Remote — уличная камера по ссылке: кадры и рамки присылает services/cv/serve.py, лица уже скрыты там.
import { decode, dedupe, type Input } from "./decode";
import { LOOKS, toHide } from "./hide";
import { Tracker } from "./tracker";
import type { Detection, Frame } from "./types";

export type EngineInfo = { provider: "webgpu" | "wasm" | "server"; quality: Quality };
export type EngineEvents = { /** Сколько процентов распознавания скачано; 100 — осталось запустить. */ onProgress?: (pct: number) => void; onReady?: (i: EngineInfo) => void; onFrame: (f: Frame) => void; onError: (message: string) => void };
/** precise — YOLO11s, находит вдвое больше людей; fast — YOLO11n для слабых устройств; top — она же для камеры, которая смотрит сверху. */
export type Quality = "precise" | "fast" | "top";
export interface Engine {
  stop(): void;
  setMinConf(v: number): void;
}

const MAX_SIDE = 1280;
const FRAME_MS = 33; // чаще 30 раз в секунду смысла нет: столько кадров у самой камеры, а телефон греется
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Один воркер на вкладку: модель грузится раз, дальше камеры переключаются мгновенно. */
type Ready = { provider: "webgpu" | "wasm"; quality: Quality };
type Look = { data: Float32Array; n: number; input: Input };
/** looks — тот же кадр мельче, в порядке scales; null — проход не удался. */
type Reply = Look & { ms: number; looks: (Look | null)[] };
class Detector {
  private worker = new Worker("/cv/detector.mjs", { type: "module" });
  private waiting = new Map<number, { ok: (r: Reply) => void; fail: (e: Error) => void }>();
  private next = 1;
  /** Когда воркер последний раз подал признак жизни: медленная загрузка — не зависшая. */
  private heard = performance.now();
  private pct: number | null = null;
  private watchers = new Set<(pct: number) => void>();
  private loaded = false;
  /** Загрузка модели висит без ошибки: ждать её дальше нет смысла. */
  get hung() {
    return !this.loaded && performance.now() - this.heard > LOAD_MS;
  }
  ready: Promise<Ready>;
  constructor(quality: Quality) {
    this.ready = new Promise((ok, fail) => {
      this.worker.onmessage = (e: MessageEvent) => {
        const m = e.data as { type: string; id?: number; message: string; pct: number } & Ready & Reply;
        this.heard = performance.now();
        if (m.type === "progress") {
          this.pct = m.pct;
          for (const w of this.watchers) w(m.pct);
          return;
        }
        if (m.type === "ready") {
          this.loaded = true;
          return ok({ provider: m.provider, quality: m.quality });
        }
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
      this.worker.postMessage({ type: "init", quality });
    });
  }
  /** Загрузка могла начаться раньше: новому зрителю сразу говорим, сколько уже есть. */
  watch(w: (pct: number) => void): () => void {
    if (!this.loaded && this.pct !== null) w(this.pct);
    this.watchers.add(w);
    return () => void this.watchers.delete(w);
  }
  /** scales — во сколько раз мельче посмотреть на этот же кадр ещё (hide.ts). */
  run(bitmap: ImageBitmap, scales: number[]): Promise<Reply> {
    const id = this.next++;
    return new Promise((ok, fail) => {
      this.waiting.set(id, { ok, fail });
      this.worker.postMessage({ type: "run", id, bitmap, scales }, [bitmap]);
    });
  }
  dispose() {
    this.worker.terminate();
    for (const w of this.waiting.values()) w.fail(new Error("disposed"));
    this.waiting.clear();
  }
}
/** Воркер сломался или завис: следующий запуск начнёт с нового. */
function drop(d: Detector) {
  if (shared === d) shared = null;
  d.dispose();
}
const STUCK_MS = 10_000;
/** Меньше, чем ждёт запуск в useRecognition (90 с): к его повтору зависший воркер уже можно заменить. */
const LOAD_MS = 80_000;
let shared: Detector | null = null;
let sharedQuality: Quality | null = null;
function detector(quality: Quality): Detector {
  if (sharedQuality !== quality) {
    shared?.dispose();
    shared = null;
    sharedQuality = quality;
  }
  const d = (shared ??= new Detector(quality));
  // Не загрузилось (нет сети) — следующая попытка начнёт с нового воркера.
  d.ready.catch(() => drop(d));
  return d;
}

/** Часы кадра: у файла — его время (пауза и скорость учитываются сами), у камеры — реальное. */
export function startLocal(video: HTMLVideoElement, live: boolean, minConf: number, quality: Quality, ev: EngineEvents): Engine {
  let alive = true;
  let conf = minConf;
  const hold = document.createElement("canvas");
  const ctx = hold.getContext("2d")!;
  const tracker = new Tracker();
  // Камера может замереть (звонок, другая программа), а видео — остаться «готовым» со старым кадром.
  // Поэтому у живой камеры обрабатываем только новые кадры: старый — это не «никто не прошёл».
  let shown = 0;
  const count = () => {
    if (!alive) return;
    shown++;
    video.requestVideoFrameCallback(count);
  };
  if (live && "requestVideoFrameCallback" in video) video.requestVideoFrameCallback(count);
  const frameNo = () => shown + (video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0) || video.currentTime;
  let running: { det: Detector; since: number } | null = null;
  let used: Detector | null = null;
  (async () => {
    const det = (used = detector(quality));
    const unwatch = det.watch((pct) => alive && ev.onProgress?.(pct));
    const { provider, quality: real } = await det.ready.finally(unwatch);
    if (!alive) return;
    ev.onReady?.({ provider, quality: real });
    let last = -1, seen = -1;
    while (alive) {
      const t = live ? performance.now() / 1000 : video.currentTime;
      const no = live ? frameNo() : t;
      if (video.readyState < 2 || !video.videoWidth || no === seen) {
        await pause(30);
        continue;
      }
      if (t < last) tracker.reset(); // перемотали назад
      last = t;
      seen = no;
      const began = performance.now();
      const k = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
      if (hold.width !== w || hold.height !== h) {
        hold.width = w;
        hold.height = h;
      }
      ctx.drawImage(video, 0, 0, w, h);
      const bitmap = await createImageBitmap(hold);
      running = { det, since: performance.now() };
      const r = await det.run(bitmap, LOOKS.map((l) => l.scale)).catch((e: unknown) => {
        drop(det);
        throw e;
      });
      running = null;
      if (!alive) return;
      const boxes = (l: Look) => decode(l.data, l.n, w, h, l.input);
      const dets = boxes(r);
      const found = toHide(dets, r.looks.map((l) => l && boxes(l)));
      tracker.ratio = w / h;
      ev.onFrame({ image: hold, width: w, height: h, tracks: tracker.update(dets, t, conf), found, t, ms: r.ms });
      await pause(Math.max(0, FRAME_MS - (performance.now() - began)));
    }
  })().catch((e: unknown) => alive && ev.onError(e instanceof Error ? e.message : String(e)));
  return {
    stop() {
      alive = false;
      if (running && performance.now() - running.since > STUCK_MS) drop(running.det);
      else if (used?.hung) drop(used);
    },
    setMinConf(v) {
      conf = v;
    },
  };
}

/** false — только если сервис отвечает и такой камеры у него точно нет. */
async function known(id: string): Promise<boolean> {
  try {
    const res = await fetch("/api/cv/sources", { signal: AbortSignal.timeout(5_000) });
    const body = (await res.json()) as { enabled?: boolean; items?: { id: string }[] };
    return !res.ok || !body.enabled || !body.items || body.items.some((x) => x.id === id);
  } catch {
    return true;
  }
}

type Packet = { t: number; w: number; h: number; ms: number; dets: Detection[]; jpg: string };

export function startRemote(sourceId: string, minConf: number, ev: EngineEvents): Engine {
  let alive = true;
  let conf = minConf;
  let busy = false;
  let ready = false;
  const tracker = new Tracker();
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
        ev.onReady?.({ provider: "server", quality: "precise" });
      }
      tracker.ratio = p.w / p.h;
      ev.onFrame({ image, width: p.w, height: p.h, tracks: tracker.update(dedupe(p.dets), p.t, conf), found: [], t: p.t, ms: p.ms });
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
    if (es.readyState !== EventSource.CLOSED || !alive) return;
    // Сервис перезапустился и забыл добавленную ссылку: сколько ни подключайся, её там нет.
    void known(sourceId).then((yes) => alive && ev.onError(yes ? "closed" : "gone"));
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
