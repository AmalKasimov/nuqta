// Общая обвязка загрузок: HTTP, снапшоты data/raw/<source>/<дата>.*, записи ingest_runs, фолбэк на снапшот.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync, gzipSync } from "node:zlib";

export type IngestResult = { rows: number; warnings: string[] };

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const rawDir = (): string => process.env.NUQTA_RAW_DIR ?? join(REPO_ROOT, "data/raw");
export const dataDir = (): string => process.env.NUQTA_DATA_DIR ?? join(REPO_ROOT, "data");
export const today = (): string => new Date().toISOString().slice(0, 10);

/** Bbox Ташкента (с запасом на Yangi Toshkent): проверка координат при загрузке (docs/07 §A). */
export const TASHKENT_BBOX = { minLon: 69.05, maxLon: 69.6, minLat: 41.1, maxLat: 41.5 } as const;
export const inTashkent = (lat: number, lon: number): boolean =>
  lat >= TASHKENT_BBOX.minLat && lat <= TASHKENT_BBOX.maxLat && lon >= TASHKENT_BBOX.minLon && lon <= TASHKENT_BBOX.maxLon;

// ---------- HTTP ----------
export async function httpGet(url: string, opts: { timeoutMs?: number; retries?: number } = {}): Promise<string> {
  const { timeoutMs = 30_000, retries = 2 } = opts;
  let last: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: "application/json,text/csv,*/*", "user-agent": "nuqta-ingest/0.1" } });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (e) {
      last = e;
      if (i < retries) await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

// ---------- Снапшоты ----------
export function writeSnapshot(source: string, ext: string, text: string, date = today()): string {
  const dir = join(rawDir(), source);
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${date}.${ext}.gz`);
  writeFileSync(path, gzipSync(text));
  return path;
}

/** Последний снапшот источника (по имени файла = дата) или null. */
export function latestSnapshot(source: string): { path: string; text: string } | null {
  const dir = join(rawDir(), source);
  if (!existsSync(dir)) return null;
  const files = readdirSync(dir).filter((f) => f.endsWith(".gz")).sort();
  const f = files[files.length - 1];
  if (!f) return null;
  const path = join(dir, f);
  return { path, text: gunzipSync(readFileSync(path)).toString("utf8") };
}

// ---------- ingest_runs ----------
export type RunRecord = {
  source: string;
  startedAt: string;
  finishedAt: string;
  status: "ok" | "fallback" | "failed";
  rows: number;
  warnings: string[];
  snapshot: string | null;
  fallbackFrom: string | null;
};

export interface RunWriter {
  write(run: RunRecord): void | Promise<void>;
}
export interface RowSink {
  /** Запись нормализованных строк. Без БД (нет .env.local / Supabase) — NullSink: строки не сохраняются, только считаются. */
  write(source: string, rows: unknown[]): void | Promise<void>;
}

/** Нет БД: ingest_runs пишем в data/raw/ingest_runs.jsonl. Подключение Supabase — отдельный RunWriter поверх таблицы ingest_runs. */
export const jsonlRunWriter: RunWriter = {
  write(run) {
    mkdirSync(rawDir(), { recursive: true });
    appendFileSync(join(rawDir(), "ingest_runs.jsonl"), `${JSON.stringify(run)}\n`);
  },
};
export const nullSink: RowSink = { write() {} };

let runWriter: RunWriter = jsonlRunWriter;
let rowSink: RowSink = nullSink;
export const setRunWriter = (w: RunWriter): void => void (runWriter = w);
export const setRowSink = (s: RowSink): void => void (rowSink = s);

// ---------- Фабрика источника ----------
export type SourceSpec<T> = {
  name: string;
  ext: string;
  /** Скачать сырьё (одной строкой). */
  fetchRaw: () => Promise<string>;
  /** Файл в data/ — резерв, если нет сети и снапшота. */
  fallbackFile?: string;
  /** Сырьё → типизированные строки + предупреждения. */
  normalize: (raw: string) => { rows: T[]; warnings: string[] };
};

export function makeSource<T>(spec: SourceSpec<T>): () => Promise<IngestResult> {
  return async () => {
    const startedAt = new Date().toISOString();
    const warnings: string[] = [];
    let raw: string | null = null;
    let snapshot: string | null = null;
    let fallbackFrom: string | null = null;
    try {
      raw = await spec.fetchRaw();
      snapshot = writeSnapshot(spec.name, spec.ext, raw);
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      const snap = latestSnapshot(spec.name);
      if (snap) {
        raw = snap.text;
        fallbackFrom = snap.path;
      } else if (spec.fallbackFile && existsSync(join(dataDir(), spec.fallbackFile))) {
        raw = readFileSync(join(dataDir(), spec.fallbackFile), "utf8");
        fallbackFrom = join("data", spec.fallbackFile);
      }
      if (raw === null) {
        await runWriter.write({ source: spec.name, startedAt, finishedAt: new Date().toISOString(), status: "failed", rows: 0, warnings: [why], snapshot: null, fallbackFrom: null });
        throw new Error(`${why}; no snapshot or data/ fallback`);
      }
      warnings.push(`источник недоступен (${why}); взят снапшот ${fallbackFrom} — внести в «Известные ограничения» kb/status.md`);
    }
    const { rows, warnings: w } = spec.normalize(raw);
    warnings.push(...w);
    await rowSink.write(spec.name, rows);
    await runWriter.write({ source: spec.name, startedAt, finishedAt: new Date().toISOString(), status: fallbackFrom ? "fallback" : "ok", rows: rows.length, warnings, snapshot, fallbackFrom });
    return { rows: rows.length, warnings };
  };
}
