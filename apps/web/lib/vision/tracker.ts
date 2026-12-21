// Простой трекер: пара «рамка — трек» по перекрытию, а если кадры редкие — по близости центра.
// Лиц и внешности не знает: связь только по положению в соседних кадрах, id живёт, пока человек в кадре.
import { iou } from "./decode";
import { groupOf, type Detection, type Track } from "./types";

type State = Track & { vx: number; vy: number; seen: number; hits: number };
/** Сколько секунд помним трек, если его закрыли прохожие. */
const KEEP_S = 1.2;
/** Новый трек показываем и считаем со второго подтверждения: одиночные ложные рамки отпадают. */
const MIN_HITS = 2;

export class Tracker {
  private tracks: State[] = [];
  private next = 1;

  reset() {
    this.tracks = [];
  }

  update(dets: Detection[], t: number): Track[] {
    this.tracks = this.tracks.filter((s) => t - s.seen <= KEEP_S && t >= s.seen);
    const pairs: { s: State; d: Detection; score: number }[] = [];
    for (const s of this.tracks) {
      const dt = t - s.seen;
      const guess = { x: s.x + s.vx * dt, y: s.y + s.vy * dt, w: s.w, h: s.h };
      for (const d of dets) {
        if (groupOf(d.kind) !== groupOf(s.kind)) continue;
        const over = iou(guess, d);
        const dist = Math.hypot(guess.x + guess.w / 2 - d.x - d.w / 2, guess.y + guess.h / 2 - d.y - d.h / 2);
        const reach = 0.7 * Math.max(d.w, d.h, s.w, s.h);
        const ratio = (d.w * d.h) / (s.w * s.h);
        if (over > 0.15) pairs.push({ s, d, score: 1 + over });
        else if (dist < reach && ratio > 0.4 && ratio < 2.5) pairs.push({ s, d, score: 1 - dist / reach });
      }
    }
    pairs.sort((a, b) => b.score - a.score);
    const usedS = new Set<State>(), usedD = new Set<Detection>();
    for (const { s, d } of pairs) {
      if (usedS.has(s) || usedD.has(d)) continue;
      usedS.add(s);
      usedD.add(d);
      const dt = Math.max(t - s.seen, 1e-3);
      s.vx = 0.6 * s.vx + 0.4 * ((d.x + d.w / 2 - s.x - s.w / 2) / dt);
      s.vy = 0.6 * s.vy + 0.4 * ((d.y + d.h / 2 - s.y - s.h / 2) / dt);
      Object.assign(s, d, { seen: t, hits: s.hits + 1 });
    }
    for (const d of dets) if (!usedD.has(d)) this.tracks.push({ ...d, id: this.next++, vx: 0, vy: 0, seen: t, hits: 1 });
    return this.tracks.filter((s) => s.seen === t && s.hits >= MIN_HITS).map(({ id, kind, conf, x, y, w, h }) => ({ id, kind, conf, x, y, w, h }));
  }
}
