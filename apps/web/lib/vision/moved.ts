// Модель для вида сверху принимает за людей кресла и стойки. Они не двигаются, поэтому в этом режиме человека показываем,
// когда он сошёл с места. На счёт проходов и на мозаику это не влияет: лицо сидящего скрыто и без рамки.
import type { Track } from "./types";

/** Доля роста: рамка на мебели дрожит в основном до 0,4, люди в холле уходят дальше за 0,6 с (services/cv/README.md). */
const MOVED = 0.4;
/** Дольше, чем трекер помнит пропавшего (3 с): вернулся с тем же номером — всё ещё тот, кто двигался. */
const FORGET_S = 4;

type Start = { x: number; y: number; moved: boolean; seen: number };

export class Movers {
  private known = new Map<number, Start>();
  /** Пропорции кадра: без них шаг вбок кажется короче, чем такой же шаг вглубь. */
  ratio = 16 / 9;

  /** Номера людей, которые ни разу не сдвинулись с места. crossed — кто пересёк линию: он точно шёл. */
  still(tracks: Track[], crossed: Iterable<number>, t: number): Set<number> {
    for (const [id, s] of this.known) if (Math.abs(t - s.seen) > FORGET_S) this.known.delete(id);
    const went = new Set(crossed);
    const out = new Set<number>();
    for (const k of tracks) {
      if (k.kind !== "person") continue;
      const x = (k.x + k.w / 2) * this.ratio, y = k.y + k.h / 2;
      const s = this.known.get(k.id) ?? { x, y, moved: false, seen: t };
      this.known.set(k.id, s);
      s.seen = t;
      // Сверху человек лежит в кадре и наискось, и поперёк: рост — длинная сторона рамки.
      s.moved ||= went.has(k.id) || Math.hypot(x - s.x, y - s.y) >= MOVED * Math.max(k.h, k.w * this.ratio);
      if (!s.moved) out.add(k.id);
    }
    return out;
  }
}
