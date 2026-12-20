#!/usr/bin/env node
// Демо-боксы для экрана «Камера сейчас» (docs/13 §3): apps/web/public/demo/live-boxes.json.
//
// Почему синтетика: services/cv по принципу приватности пишет только агрегаты по 15 мин
// (services/cv/out/round*/*-live.json — счётчики по линиям, без кадров, боксов и треков),
// поэтому реальных покадровых боксов в репо нет и быть не должно. Здесь — явно смоделированные
// треки (demo: true): люди идут по двум тротуарам, машины едут по двум полосам, сцена сбоку,
// как камера у двери в LIVE-TEST.md (Сукхумвит/Патонг). Темп ускорен, чтобы за 30 с было что показать.
//
// Ролик зациклен без шва: позиция трека считается по модулю длительности, поэтому каждый трек
// пересекает линию подсчёта ровно один раз за цикл. Счётчик на экране считает пересечения сам.
//
// Запуск: node scripts/live-boxes-demo.mjs   (детерминированно, seed ниже)
import { writeFileSync } from "node:fs";

const SEED = 2012;
const DURATION = 30; // с, длина цикла
const FPS = 5; // кадров боксов в секунду; между кадрами клиент интерполирует
const LINE_X = 0.5; // вертикальная линия подсчёта, доля ширины кадра

function mulberry32(a) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const between = (a, b) => a + (b - a) * rnd();

// Полосы сцены (доли кадра 16:9), совпадают со схемой фона в LiveFrame.tsx.
const LANES = [
  { kind: "person", n: 8, bottom: 0.435, h: [0.11, 0.13], aspect: 0.32, cross: [12, 17], dir: 0 }, // дальний тротуар
  { kind: "car", n: 5, bottom: 0.585, h: [0.1, 0.115], aspect: 2.1, cross: [3.2, 4.2], dir: -1 }, // дальняя полоса, справа налево
  { kind: "car", n: 6, bottom: 0.73, h: [0.13, 0.15], aspect: 2.2, cross: [2.6, 3.4], dir: 1 }, // ближняя полоса, слева направо
  { kind: "person", n: 9, bottom: 0.96, h: [0.2, 0.24], aspect: 0.34, cross: [8, 12], dir: 0 }, // ближний тротуар
];

const tracks = [];
let id = 1;
for (const lane of LANES) {
  // Старты равномерно по циклу с дрожанием — без толп и пустых окон.
  for (let k = 0; k < lane.n; k++) {
    const h = between(...lane.h);
    const w = (h * lane.aspect * 9) / 16; // аспект в пикселях → доли кадра 16:9
    const dir = lane.dir || (rnd() < 0.5 ? 1 : -1);
    tracks.push({
      id: id++,
      kind: lane.kind,
      w,
      h,
      y: lane.bottom - h + between(-0.006, 0.006),
      dir,
      start: ((k + between(0.1, 0.9)) / lane.n) * DURATION,
      cross: between(...lane.cross), // за сколько секунд проходит кадр целиком
      bob: lane.kind === "person" ? between(0.002, 0.004) : 0,
      phase: between(0, Math.PI * 2),
    });
  }
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const frames = [];
for (let f = 0; f < DURATION * FPS; f++) {
  const t = f / FPS;
  const boxes = [];
  for (const tr of tracks) {
    const age = (((t - tr.start) % DURATION) + DURATION) % DURATION; // 0..DURATION, зацикленно
    if (age > tr.cross) continue;
    const p = age / tr.cross; // 0 → 1 по кадру: от -w до 1
    const left = -tr.w + p * (1 + tr.w);
    const x = tr.dir === 1 ? left : 1 - tr.w - left; // зеркально для движения влево
    const y = tr.y + tr.bob * Math.sin(age * 9 + tr.phase);
    boxes.push({ id: tr.id, x: r3(x), y: r3(y), w: r3(tr.w), h: r3(tr.h), kind: tr.kind });
  }
  frames.push({ t: r3(t), boxes });
}

const out = {
  demo: true,
  source:
    "synthetic: scripts/live-boxes-demo.mjs (seed 2012). services/cv stores only 15-min aggregates (no per-frame boxes), so tracks are modelled.",
  duration: DURATION,
  fps: FPS,
  line: { x: LINE_X },
  frames,
};
writeFileSync(new URL("../apps/web/public/demo/live-boxes.json", import.meta.url), JSON.stringify(out) + "\n");
console.log(`live-boxes.json: ${tracks.length} tracks, ${frames.length} frames`);
