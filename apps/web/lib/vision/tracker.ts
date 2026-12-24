// Трекер по образцу ByteTrack: сперва уверенные рамки, затем слабые — ими только продолжаем уже известный трек
// (человека наполовину закрыли — уверенность падает, но это тот же человек). Лиц и внешности не знает: связь только по
// положению и размеру. Пропавшего помним несколько секунд: вернулся рядом — тот же номер, а не новый прохожий.
import { iou } from "./decode";
import { groupOf, type Box, type Detection, type Track } from "./types";

type State = Track & { vx: number; vy: number; seen: number; born: number; hits: number; spot: { x: number; y: number; t: number } };
/** Сколько секунд помним пропавшего. */
const KEEP_S = 3;
/** Столько секунд пропавший, по нашей догадке, идёт дальше с той же скоростью. Человека дольше: его закрывает встречный или попутчик. */
const COAST_S = { person: 1, vehicle: 0.5 };
/** Новый трек показываем и считаем с третьего подтверждения и не раньше: одиночные ложные рамки отпадают. */
const MIN_HITS = 3;
const MIN_AGE_S = 0.2;
/** Кто столько секунд не сходил с места, считается стоящим: манекен, плакат, продавец у входа. */
const STILL_S = 2;
/** Стоящий — это сдвиг центра не дальше такой доли роста. */
const STILL_MOVE = 0.15;
/** Стоящего ищем только рядом: иначе прохожий, заслонивший витрину, получает номер манекена. */
const STILL_REACH = 0.25;
/** И рамка должна совпасть с ним наполовину: крупный прохожий накрывает мелкую фигуру в витрине на 15–40%. */
const STILL_OVER = 0.5;
/** Рост человека между кадрами не меняется в разы. Иначе номер того, кого заслонили, уходит к заслонившему — лишний проход. */
const SAME_SIZE = 1.7;
/** Как далеко, в долях роста, ищем человека, чья рамка уже не перекрывает прежнюю: дальше номер достаётся соседу. */
const REACH = 0.4;

const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export class Tracker {
  private tracks: State[] = [];
  /** Номера не повторяются и после перезапуска камеры: иначе нового человека примут за уже посчитанного. */
  private static next = 1;
  private last = -Infinity;
  /** Пропорции кадра: без них шаг вбок кажется короче, чем такой же шаг вглубь. */
  ratio = 16 / 9;

  reset() {
    this.tracks = [];
    this.last = -Infinity;
  }

  /** dets — рамки от LOW_CONF; sure — порог, с которого рамка может начать новый трек. */
  update(dets: Detection[], t: number, sure = 0): Track[] {
    if (t < this.last) this.tracks = [];
    this.last = t;
    this.tracks = this.tracks.filter((s) => t - s.seen <= (s.hits >= MIN_HITS ? KEEP_S : 0.5));
    const free = new Set(this.tracks);
    const strong = dets.filter((d) => d.conf >= sure);
    const left = this.match(free, strong, t, true);
    this.match(free, dets.filter((d) => d.conf < sure), t, false);
    for (const d of left) this.tracks.push({ ...d, id: Tracker.next++, vx: 0, vy: 0, seen: t, born: t, hits: 1, spot: { ...center(d), t } });
    return this.tracks
      .filter((s) => s.seen === t && s.hits >= MIN_HITS && t - s.born >= MIN_AGE_S)
      .map(({ id, kind, conf, x, y, w, h }) => ({ id, kind, conf, x, y, w, h }));
  }

  /** Лучшие пары забирают друг друга первыми. Возвращает рамки без пары. */
  private match(free: Set<State>, dets: Detection[], t: number, strong: boolean): Detection[] {
    const pairs: { s: State; d: Detection; score: number }[] = [];
    for (const s of free) {
      const gap = t - s.seen;
      const go = Math.min(gap, COAST_S[groupOf(s.kind)]);
      const guess = { x: s.x + s.vx * go, y: s.y + s.vy * go, w: s.w, h: s.h };
      const g = center(guess);
      const still = s.seen - s.spot.t >= STILL_S;
      for (const d of dets) {
        if (groupOf(d.kind) !== groupOf(s.kind)) continue;
        const over = iou(guess, d);
        const size = Math.max(d.h / s.h, s.h / d.h);
        // Машину у края кадра или за столбом видно частью: её рамка меняется в разы и сама по себе.
        if (d.kind === "person" && size > SAME_SIZE + gap * 0.3) continue;
        if (over > (still ? STILL_OVER : strong ? 0.15 : 0.35)) {
          // Идут рядом, рамки накрывают друг друга: своего узнаём по линии ног — кто дальше от камеры, у того ноги выше в кадре.
          const feet = d.kind === "person" ? Math.abs(guess.y + guess.h - d.y - d.h) / Math.max(s.h, d.h) : 0;
          pairs.push({ s, d, score: 1 + over - feet });
          continue;
        }
        if (!strong) continue;
        const c = center(d);
        const reach = still ? s.h * STILL_REACH : Math.max(s.h, d.h) * (REACH + Math.min(gap, 1.5) * 0.5);
        const dist = Math.hypot((g.x - c.x) * this.ratio, g.y - c.y);
        if (dist < reach && size < SAME_SIZE) pairs.push({ s, d, score: (1 - dist / reach) * (1 - gap / KEEP_S) });
      }
    }
    pairs.sort((a, b) => b.score - a.score);
    const used = new Set<Detection>();
    for (const { s, d } of pairs) {
      if (!free.has(s) || used.has(d)) continue;
      free.delete(s);
      used.add(d);
      const dt = Math.max(t - s.seen, 1e-3);
      const a = center(s), b = center(d);
      s.vx = 0.6 * s.vx + (0.4 * (b.x - a.x)) / dt;
      s.vy = 0.6 * s.vy + (0.4 * (b.y - a.y)) / dt;
      if (Math.hypot((b.x - s.spot.x) * this.ratio, b.y - s.spot.y) > STILL_MOVE * s.h) s.spot = { ...b, t };
      Object.assign(s, d, { seen: t, hits: s.hits + 1 });
    }
    return dets.filter((d) => !used.has(d));
  }
}
