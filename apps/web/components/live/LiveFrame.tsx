"use client";
// Кадр «Камеры сейчас» (docs/13 §1.5, §2): режим «схема» — нейтральный фон без людей + боксы-силуэты на canvas,
// линия подсчёта, бейдж LIVE, водяной знак. Если рядом лежит уже заблюренный ролик public/demo/live-blurred.mp4 —
// играет под боксами вместо схемы, часы боксов идут по видео. Сырого видео здесь нет и быть не должно.
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@nuqta/ui-kit";
import { Pulse } from "@/components/motion";
import { boxesAt, countAt, crossingTimes, crossings, type Box, type Clip, type Counts } from "./clip";

const VIDEO_SRC = "/demo/live-blurred.mp4";
/** Сколько секунд бокс подсвечен после пересечения линии. */
const FLASH_S = 0.6;
/** Самый большой шаг часов за кадр: после фона вкладки запись и счётчик не прыгают рывком. */
const MAX_DT_S = 0.5;

type Palette = { accent: string; ink: string; surface: string };

function readPalette(el: Element): Palette {
  const s = getComputedStyle(el);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return { accent: v("--color-accent"), ink: v("--color-ink"), surface: v("--color-surface") };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rr);
}

function drawPerson(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, hot: boolean) {
  // Силуэт без деталей: голова и корпус. Это схема, а не изображение человека.
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.3;
  const head = Math.min(w * 0.36, h * 0.13);
  ctx.beginPath();
  ctx.arc(x + w / 2, y + head + h * 0.02, head, 0, Math.PI * 2);
  ctx.fill();
  roundRect(ctx, x + w * 0.16, y + head * 2 + h * 0.05, w * 0.68, h - head * 2 - h * 0.05, w * 0.3);
  ctx.fill();
  if (hot) {
    ctx.globalAlpha = 0.16;
    roundRect(ctx, x, y, w, h, 4);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 4);
  ctx.stroke();
}

function drawCar(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, hot: boolean) {
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.22;
  roundRect(ctx, x + w * 0.22, y + h * 0.06, w * 0.52, h * 0.42, h * 0.16); // кабина
  ctx.fill();
  roundRect(ctx, x + w * 0.04, y + h * 0.36, w * 0.92, h * 0.44, h * 0.16); // корпус
  ctx.fill();
  ctx.globalAlpha = 0.45;
  for (const cx of [0.24, 0.76]) {
    ctx.beginPath();
    ctx.arc(x + w * cx, y + h * 0.82, h * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  if (hot) {
    ctx.globalAlpha = 0.12;
    roundRect(ctx, x, y, w, h, 5);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, 5);
  ctx.stroke();
}

function draw(ctx: CanvasRenderingContext2D, W: number, H: number, clip: Clip, boxes: Box[], t: number, flash: Map<number, number>, pal: Palette) {
  ctx.clearRect(0, 0, W, H);
  // Линия подсчёта: пунктир по всей высоте кадра.
  const lx = Math.round(clip.lineX * W) + 0.5;
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(lx, 0);
  ctx.lineTo(lx, H);
  ctx.stroke();
  ctx.setLineDash([]);
  // Машины под людьми: тротуары ближе к камере, чем дальняя полоса.
  const order = [...boxes].sort((a, b) => a.y + a.h - (b.y + b.h));
  for (const b of order) {
    const ft = b.id !== undefined ? flash.get(b.id) : undefined;
    const since = ft === undefined ? Infinity : (((t - ft) % clip.duration) + clip.duration) % clip.duration;
    const hot = since < FLASH_S;
    const [x, y, w, h] = [b.x * W, b.y * H, b.w * W, b.h * H];
    if (b.kind === "person") drawPerson(ctx, x, y, w, h, pal.accent, hot);
    else drawCar(ctx, x, y, w, h, pal.ink, hot);
  }
}

export function LiveFrame({
  clip,
  reduced,
  watermark,
  onCounts,
}: {
  clip: Clip;
  reduced: boolean;
  watermark: string;
  onCounts: (c: Counts) => void;
}) {
  const t = useT();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [video, setVideo] = useState(false);
  const events = useMemo(() => crossings(clip), [clip]);
  const flash = useMemo(() => crossingTimes(events), [events]);
  const countsRef = useRef(onCounts);
  useEffect(() => {
    countsRef.current = onCounts;
  }, [onCounts]);

  // Заблюренный ролик необязателен: есть файл — показываем, нет — остаёмся в «схеме».
  useEffect(() => {
    if (reduced) return;
    let alive = true;
    fetch(VIDEO_SRC, { method: "HEAD" }).then(
      (r) => alive && r.ok && (r.headers.get("content-type") ?? "").startsWith("video/") && setVideo(true),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [reduced]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pal = readPalette(wrap);
    let W = 0;
    let H = 0;
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width;
      H = r.height;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    let last = -1;
    const emit = (elapsed: number) => {
      const c = countAt(events, clip.duration, elapsed);
      const key = c.person * 1e6 + c.car;
      if (key !== last) {
        last = key;
        countsRef.current(c);
      }
    };

    if (reduced) {
      // Без движения: один кадр из середины записи, счётчик — честный итог за всю запись.
      const still = () => draw(ctx, W, H, clip, boxesAt(clip, clip.duration / 2), clip.duration / 2, new Map(), pal);
      still();
      emit(clip.duration);
      const ro = new ResizeObserver(() => {
        resize();
        still();
      });
      ro.observe(wrap);
      return () => ro.disconnect();
    }

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    let raf = 0;
    let prev = performance.now();
    let elapsed = 0; // секунд просмотра, растёт монотонно (нужно для счётчика «с начала просмотра»)
    let vLoops = 0;
    let vPrev = 0;
    const tick = (now: number) => {
      const v = videoRef.current;
      if (v && v.readyState >= 2 && !v.paused) {
        // Часы по ролику: боксы совпадают с кадром, перескок в начало = новый цикл.
        if (v.currentTime < vPrev) vLoops++;
        vPrev = v.currentTime;
        elapsed = vLoops * clip.duration + Math.min(v.currentTime, clip.duration);
      } else {
        elapsed += Math.min(MAX_DT_S, (now - prev) / 1000);
      }
      prev = now;
      const tt = elapsed % clip.duration;
      draw(ctx, W, H, clip, boxesAt(clip, tt), tt, flash, pal);
      emit(elapsed);
      raf = requestAnimationFrame(tick);
    };
    emit(0);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [clip, events, flash, reduced]);

  return (
    <div ref={wrapRef} data-block="live-frame" className="relative aspect-video w-full overflow-hidden rounded-card bg-sunken">
      {video ? (
        <video ref={videoRef} src={VIDEO_SRC} className="absolute inset-0 size-full object-cover" autoPlay muted loop playsInline aria-hidden="true" />
      ) : (
        <Scene />
      )}
      <canvas ref={canvasRef} role="img" aria-label={t("measure.live.frameAria")} className="absolute inset-0 size-full" />

      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-2">
        <span className="inline-flex h-6 items-center gap-1.5 rounded-pill bg-scrim/75 px-2.5 text-[12px] font-semibold leading-none text-on-accent">
          <Pulse size={7} pulse={!reduced} />
          {t("measure.live.badge")}
        </span>
        {clip.demo && (
          <span className="inline-flex h-6 items-center rounded-pill bg-surface/85 px-2.5 text-[12px] font-medium leading-none text-ink-2">
            {t("measure.live.demoRecord")}
          </span>
        )}
      </div>
      {/* Водяной знак вместо запрета скриншотов (docs/13 §1.4): заказ и время на каждом кадре. */}
      <p className="pointer-events-none absolute bottom-2 right-2.5 max-w-[calc(100%-20px)] truncate rounded-pill bg-surface/70 px-2 text-[11px] font-medium leading-[18px] tabular-nums text-ink/60">
        {watermark}
      </p>
    </div>
  );
}

/**
 * Нейтральный фон «схемы»: улица сбоку, как камера у двери (services/cv/LIVE-TEST.md) — фасады, дальний тротуар,
 * две полосы, ближний тротуар. Полосы совпадают с треками в scripts/live-boxes-demo.mjs. Только токены, без фото.
 */
function Scene() {
  const facades = [
    { x: 0, w: 34, h: 26 },
    { x: 36, w: 28, h: 22 },
    { x: 66, w: 40, h: 28 },
    { x: 108, w: 24, h: 20 },
    { x: 134, w: 26, h: 25 },
  ];
  return (
    <svg aria-hidden="true" viewBox="0 0 160 90" preserveAspectRatio="none" className="absolute inset-0 size-full">
      <rect width="160" height="31" className="fill-sunken" />
      {facades.map((f) => (
        <g key={f.x}>
          <rect x={f.x} y={31 - f.h} width={f.w} height={f.h} className="fill-surface" />
          {/* Витрина и навес первого этажа */}
          <rect x={f.x + 3} y={23} width={f.w - 6} height={8} className="fill-line" />
          <rect x={f.x + 2} y={21.5} width={f.w - 4} height={1.6} className="fill-accent-soft" />
          {Array.from({ length: Math.floor((f.w - 4) / 7) }, (_, k) => (
            <rect key={k} x={f.x + 4 + k * 7} y={31 - f.h + 4} width={3.5} height={4} className="fill-sunken" />
          ))}
        </g>
      ))}
      <rect y="31" width="160" height="9" className="fill-bar" />
      <rect y="39.6" width="160" height="27" className="fill-ink-3" opacity="0.32" />
      {Array.from({ length: 10 }, (_, k) => (
        <rect key={k} x={4 + k * 16} y="52.6" width="8" height="0.9" className="fill-surface" opacity="0.9" />
      ))}
      <rect y="66.6" width="160" height="1.4" className="fill-line" />
      <rect y="68" width="160" height="22" className="fill-sunken" />
    </svg>
  );
}
