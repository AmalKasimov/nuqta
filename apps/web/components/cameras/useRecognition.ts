"use client";
// Источник → движок → холст и счёт. Сырое видео на экран не попадает: видно только кадр со скрытыми лицами.
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useT } from "@nuqta/ui-kit";
import { DEFAULT_LINE, LineCounter, PASS_LINE, emptyTally, type Crossing, type Tally } from "@/lib/vision/counter";
import { GroupFinder, type Parties } from "@/lib/vision/groups";
import { drawFrame, type Palette } from "@/lib/vision/draw";
import { startLocal, startRemote, type Engine, type EngineInfo, type Quality } from "@/lib/vision/engine";
import { groupOf, type Frame, type Line } from "@/lib/vision/types";
import { cameraError, linkError, type Source } from "./source";

/** passed — прохожие через вторую линию, только в режиме двери. */
export type Stats = { tally: Tally; passed: number; now: { person: number; vehicle: number }; repeats: number; parties: Parties; events: Crossing[]; from: number; t: number; fps: number };
export type Phase = { state: "loading" } | { state: "on" } | { state: "error"; code: string };
const EMPTY: Stats = { tally: emptyTally(), passed: 0, now: { person: 0, vehicle: 0 }, repeats: 0, parties: { groups: 0, people: 0 }, events: [], from: 0, t: 0, fps: 0 };
const HOT_S = 0.6;
const UI_MS = 250; // цифры в панели обновляются 4 раза в секунду, кадр — с полной частотой

function palette(el: HTMLElement): Palette {
  const s = getComputedStyle(el);
  const v = (k: string) => s.getPropertyValue(k).trim();
  return { person: v("--color-accent"), vehicle: v("--color-vehicle"), onColor: v("--color-on-accent") };
}

export function useRecognition(source: Source, canvas: RefObject<HTMLCanvasElement | null>, video: RefObject<HTMLVideoElement | null>) {
  const t = useT();
  const [phase, setPhase] = useState<Phase>({ state: "loading" });
  const [stats, setStats] = useState<Stats>(EMPTY);
  const [ratio, setRatio] = useState(16 / 9);
  const [line, setLineState] = useState<Line>((source.kind === "link" && source.line) || DEFAULT_LINE);
  const [passLine, setPassLineState] = useState<Line>(PASS_LINE);
  const [boxes, setBoxes] = useState(true);
  const [conf, setConfState] = useState(0.35);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [nonce, setNonce] = useState(0);
  // На телефоне начинаем с лёгкой модели (5 МБ вместо 19), точную можно включить в настройках.
  const [quality, setQuality] = useState<Quality>(() => (typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches ? "fast" : "precise"));
  const [info, setInfo] = useState<EngineInfo | null>(null);

  const engine = useRef<Engine | null>(null);
  const counter = useRef<LineCounter>(null as unknown as LineCounter);
  counter.current ??= new LineCounter(line);
  const passers = useRef<LineCounter>(null as unknown as LineCounter);
  passers.current ??= new LineCounter(PASS_LINE);
  const groups = useRef<GroupFinder>(null as unknown as GroupFinder);
  groups.current ??= new GroupFinder();
  const events = useRef<Crossing[]>([]);
  const from = useRef<number | null>(null);
  const live = useRef({ boxes, conf, t });
  live.current = { boxes, conf, t };

  const reset = useCallback((next?: Line, pass?: Line) => {
    counter.current.reset(next);
    passers.current.reset(pass);
    groups.current.resetPasses();
    events.current = [];
    from.current = null;
    setStats((s) => ({ ...EMPTY, now: s.now, fps: s.fps, from: s.t, t: s.t }));
  }, []);

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    let url: string | null = null;
    let colors: Palette | null = null;
    let last = -Infinity, shownAt = 0, prevWall = 0, fps = 0, drawn = false;
    const hot = new Map<number, number>();
    const el = video.current!;
    const fail = (code: string) => {
      if (!alive) return;
      engine.current?.stop();
      setPhase({ state: "error", code });
    };
    setPhase({ state: "loading" });
    groups.current = new GroupFinder();
    reset();

    const onFrame = (f: Frame) => {
      const c = canvas.current;
      const ctx = c?.getContext("2d");
      if (!c || !ctx) return;
      if (c.width !== f.width || c.height !== f.height) {
        c.width = f.width;
        c.height = f.height;
        setRatio(f.width / f.height);
        counter.current.reset(undefined, f.width / f.height);
        passers.current.reset(undefined, f.width / f.height);
        groups.current = new GroupFinder(f.width / f.height);
      }
      // Запись отмотали назад: считаем заново, иначе одни и те же люди посчитаются дважды.
      if (f.t < last - 0.05) {
        counter.current.reset();
        passers.current.reset();
        events.current = [];
        from.current = null;
        hot.clear();
      }
      last = f.t;
      from.current ??= f.t;
      const crossed = counter.current.update(f.tracks, f.t);
      passers.current.update(f.tracks, f.t);
      const together = groups.current.update(f.tracks, crossed, f.t);
      for (const x of crossed) hot.set(x.id, f.t);
      for (const [id, at] of hot) if (f.t - at > HOT_S) hot.delete(id);
      if (crossed.length) events.current = [...events.current, ...crossed];
      drawFrame(ctx, f, { together, boxes: live.current.boxes, hot: new Set(hot.keys()), label: (x) => `${live.current.t(`platform.cam.kind.${x.kind}`)} ${x.id}`, palette: (colors ??= palette(c)) });
      const wall = performance.now();
      if (prevWall) fps = fps ? fps * 0.9 + (1000 / (wall - prevWall)) * 0.1 : 1000 / (wall - prevWall);
      prevWall = wall;
      if (!drawn) {
        drawn = true;
        setPhase({ state: "on" });
      }
      if (crossed.length || wall - shownAt > UI_MS) {
        shownAt = wall;
        const person = f.tracks.filter((x) => groupOf(x.kind) === "person").length;
        const { person: p, vehicle: v } = counter.current.tally;
        setStats({ tally: { person: { ...p }, vehicle: { ...v } }, passed: passers.current.tally.person.in + passers.current.tally.person.out, now: { person, vehicle: f.tracks.length - person }, repeats: counter.current.repeats, parties: groups.current.passes, events: events.current, from: from.current, t: f.t, fps });
      }
    };

    (async () => {
      if (source.kind === "link") {
        engine.current = startRemote(source.id, live.current.conf, { onReady: setInfo, onFrame, onError: (m) => fail(linkError(m)) });
        return;
      }
      if (source.kind === "device") {
        if (!navigator.mediaDevices?.getUserMedia) return fail("insecure");
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...(source.deviceId ? { deviceId: { exact: source.deviceId } } : { facingMode: { ideal: "environment" } }) },
          });
        } catch (e) {
          return fail(cameraError(e));
        }
        if (!alive) return stream.getTracks().forEach((x) => x.stop());
        stream.getVideoTracks()[0]?.addEventListener("ended", () => fail("closed"));
        el.srcObject = stream;
        const all = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!alive) return;
        setDevices(all.filter((d) => d.kind === "videoinput" && d.deviceId));
      } else {
        url = URL.createObjectURL(source.file);
        el.srcObject = null;
        el.onerror = () => fail("codec");
        el.src = url;
      }
      // Запись стартует, когда детектор готов: иначе начало проиграется, пока грузится модель.
      const isLive = source.kind === "device";
      if (isLive) await el.play().catch(() => undefined);
      if (!alive) return;
      engine.current = startLocal(el, isLive, live.current.conf, quality, {
        onReady: (i) => {
          setInfo(i);
          void el.play().catch(() => undefined);
        },
        onFrame,
        onError: () => fail("model"),
      });
    })();

    return () => {
      alive = false;
      engine.current?.stop();
      engine.current = null;
      stream?.getTracks().forEach((x) => x.stop());
      el.onerror = null;
      el.pause();
      el.srcObject = null;
      el.removeAttribute("src");
      el.load();
      if (url) URL.revokeObjectURL(url);
    };
  }, [source, nonce, quality, canvas, video, reset]);

  return {
    phase,
    stats,
    ratio,
    line,
    passLine,
    boxes,
    conf,
    devices,
    info,
    quality,
    setQuality,
    setBoxes,
    setConf: useCallback((v: number) => {
      setConfState(v);
      engine.current?.setMinConf(v);
    }, []),
    setLine: useCallback((l: Line) => {
      setLineState(l);
      reset(l);
    }, [reset]),
    // Прохожих и вошедших сравниваем за одни и те же минуты: двигаем любую линию — счёт с нуля у обеих.
    setPassLine: useCallback((l: Line) => {
      setPassLineState(l);
      reset(undefined, l);
    }, [reset]),
    reset: useCallback(() => reset(), [reset]),
    retry: useCallback(() => setNonce((n) => n + 1), []),
  };
}
export type Recognition = ReturnType<typeof useRecognition>;
