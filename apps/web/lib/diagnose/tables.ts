// Таблицы по 15 минут от камеры и от ручного счёта → числа для разбора, без ручного переноса.

export type Row = { ts: number; people: number; entered: number; minutes: number };
export type Table = { rows: Row[]; hasEntered: boolean };
export type Kind = "camera" | "hand";
export type TableProblem = "badTable" | "needDoor" | "notHand" | "twice";

const WINDOW_MIN = 15;
/** Сверяем только отрезки, которые и камера, и человек смотрели почти целиком: иначе минуты разные. */
const FULL_MIN = 14;

/** Один файл. Столбец left пишет только камера в режиме двери: по нему и отличаем её от ручного счёта. */
export function parseTable(csv: string, kind: Kind): Table | TableProblem {
  const [head = "", ...lines] = csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const cols = head.split(",").map((x) => x.trim());
  const at = (k: string) => cols.indexOf(k);
  if (["ts_15m", "people", "minutes_observed"].some((k) => at(k) < 0) || !lines.length) return "badTable";
  if (kind === "camera" && at("left") < 0) return "needDoor";
  if (kind === "hand" && at("left") >= 0) return "notHand";
  const hasEntered = at("entered") >= 0;
  const rows: Row[] = [];
  for (const line of lines) {
    const v = line.split(",");
    const n = (k: string) => (v[at(k)]?.trim() ? Number(v[at(k)]) : NaN);
    const row = { ts: Date.parse(v[at("ts_15m")] ?? ""), people: n("people"), entered: hasEntered ? n("entered") : 0, minutes: n("minutes_observed") };
    if (!Object.values(row).every(Number.isFinite) || Math.min(row.people, row.entered, row.minutes) < 0) return "badTable";
    rows.push(row);
  }
  return { rows, hasEntered };
}

/** Несколько файлов за день: части одного отрезка складываются. Больше 15 минут в отрезке — файл выбрали дважды. */
export function join(tables: Table[]): Table | "twice" {
  const all = new Map<number, Row>();
  for (const r of tables.flatMap((x) => x.rows)) {
    const p = all.get(r.ts);
    all.set(r.ts, p ? { ts: r.ts, people: p.people + r.people, entered: p.entered + r.entered, minutes: p.minutes + r.minutes } : r);
  }
  const rows = [...all.values()].sort((a, b) => a.ts - b.ts);
  if (rows.some((r) => r.minutes > WINDOW_MIN + 0.5)) return "twice";
  return { rows, hasEntered: tables.every((x) => x.hasEntered) };
}

export function readTables(files: string[], kind: Kind): Table | TableProblem {
  const read: Table[] = [];
  for (const f of files) {
    const x = parseTable(f, kind);
    if (typeof x === "string") return x;
    read.push(x);
  }
  return join(read);
}

export const total = (x: Table) => x.rows.reduce((a, r) => ({ people: a.people + r.people, entered: a.entered + r.entered, minutes: a.minutes + r.minutes }), { people: 0, entered: 0, minutes: 0 });

/** Полные отрезки, которые были у обеих камер: точки сравниваем только за одно и то же время. */
export function common(a: Table, b: Table): { a: Table; b: Table } {
  const full = (x: Table) => new Set(x.rows.filter((r) => r.minutes >= FULL_MIN).map((r) => r.ts));
  const fa = full(a), fb = full(b);
  const cut = (x: Table): Table => ({ ...x, rows: x.rows.filter((r) => fa.has(r.ts) && fb.has(r.ts)) });
  return { a: cut(a), b: cut(b) };
}
/** Отрезки подряд — одним промежутком [от, до]: за эти часы и нужны чеки. */
export function spans(x: Table): [number, number][] {
  const out: [number, number][] = [];
  for (const { ts } of x.rows) {
    const last = out[out.length - 1];
    if (last && last[1] === ts) last[1] = ts + WINDOW_MIN * 60_000;
    else out.push([ts, ts + WINDOW_MIN * 60_000]);
  }
  return out;
}

/** Одни и те же отрезки у камеры и у человека. entered — только если человек отмечал вошедших. */
export function compare(camera: Table, hand: Table) {
  const by = new Map(hand.rows.filter((r) => r.minutes >= FULL_MIN).map((r) => [r.ts, r]));
  const out = { windows: 0, camera: 0, hand: 0, entered: hand.hasEntered ? { camera: 0, hand: 0 } : null };
  for (const c of camera.rows) {
    const h = by.get(c.ts);
    if (!h || c.minutes < FULL_MIN) continue;
    out.windows++;
    out.camera += c.people;
    out.hand += h.people;
    if (out.entered) {
      out.entered.camera += c.entered;
      out.entered.hand += h.entered;
    }
  }
  return out;
}
