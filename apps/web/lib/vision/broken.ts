// Оборванные проходы. Номер человека часто рвётся у самой линии: его заслонил встречный, и счётчик не видит ни конца
// одного пути, ни начала другого. Дошёл до линии и пропал — прошёл. Появился на ней и ушёл дальше — прошёл.
// Обрыв до линии и сразу после неё в одну сторону — один и тот же человек. Кто потоптался и ушёл обратно, номер не
// теряет и сюда не попадает. Замер — services/cv/README.md.

/** Столько ростов человек должен пройти по свою сторону линии: иначе это не путь, а топтание. */
const FAR = 0.65;
/** Так близко к линии (в ростах) его должны потерять или найти. */
const NEAR = 0.06;
/** За столько секунд проходят половину пути; столько же ждём, не появится ли человек под новым номером. */
const HALF_S = 2.5;
/** Раньше не решаем: новый номер мог появиться через HALF_S и ещё столько же идти от линии. */
const WAIT_S = 2 * HALF_S + 0.2;

type Way = 1 | -1;
type Path = { born: number; from: number; t: number; /** с какой стороны пришёл издали */ side: Way | 0; /** когда дошёл до линии */ near: number | null; done: boolean };
export type Half = { id: number; to: Way; t: number };

export class Broken {
  private paths = new Map<number, Path>();

  clear() {
    this.paths.clear();
  }

  /** k — расстояние до линии в ростах, со знаком стороны; null — не напротив линии, а мимо её конца. passed — проход уже засчитан или замечен как повтор. */
  see(id: number, k: number | null, passed: boolean, t: number): Half | null {
    let p = this.paths.get(id);
    if (!p) this.paths.set(id, (p = { born: t, from: k ?? NaN, t, side: 0, near: null, done: false }));
    p.t = t;
    if (p.done) return null;
    if (k === null) {
      Object.assign(p, { from: NaN, side: 0, near: null });
      return null;
    }
    if (passed) {
      // Засчитала сама линия. Если вдали его не видели, начало пути осталось под прежним номером.
      p.done = true;
      if (!p.side) this.join(id, p.born, k > 0 ? 1 : -1);
      return null;
    }
    const at: Way = k > 0 ? 1 : -1;
    if (Math.abs(k) >= FAR) {
      if (t - p.born <= HALF_S && p.from * at <= NEAR) {
        p.done = true;
        this.join(id, p.born, at);
        return { id, to: at, t };
      }
      p.side = at;
      p.near = null;
    } else if (p.side && k * p.side <= NEAR) p.near ??= t;
    return null;
  }

  /** Кто дошёл до линии, пропал и не нашёлся. */
  gone(t: number): Half[] {
    const out: Half[] = [];
    for (const [id, p] of this.paths) {
      if (t - p.t <= WAIT_S && t >= p.t) continue;
      this.paths.delete(id);
      if (t >= p.t && this.lost(p)) out.push({ id, to: -p.side as Way, t: p.t });
    }
    return out;
  }

  private lost(p: Path): boolean {
    return !p.done && p.side !== 0 && p.near !== null && p.t - p.near <= HALF_S;
  }

  /** Тот же человек под новым номером: начало его пути отдельно не считаем. */
  private join(id: number, born: number, to: Way) {
    for (const [other, p] of this.paths) {
      if (other === id || !this.lost(p) || -p.side !== to || born < p.t || born - p.t > HALF_S) continue;
      p.done = true;
      return;
    }
  }
}
