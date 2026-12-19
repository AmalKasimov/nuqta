import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { latestSnapshot, makeSource, setRunWriter, jsonlRunWriter, writeSnapshot } from "./lib";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "nuqta-raw-"));
  process.env.NUQTA_RAW_DIR = dir;
});
afterEach(() => {
  delete process.env.NUQTA_RAW_DIR;
  setRunWriter(jsonlRunWriter);
});

const norm = (raw: string) => ({ rows: raw.split(","), warnings: [] });

describe("makeSource", () => {
  it("успех: снапшот data/raw/<source>/<дата>.* и запись в ingest_runs.jsonl", async () => {
    const r = await makeSource({ name: "t", ext: "json", fetchRaw: async () => "a,b,c", normalize: norm })();
    expect(r.rows).toBe(3);
    expect(latestSnapshot("t")?.text).toBe("a,b,c");
    const run = JSON.parse(readFileSync(join(dir, "ingest_runs.jsonl"), "utf8").trim()) as { status: string; rows: number };
    expect(run).toMatchObject({ status: "ok", rows: 3 });
  });
  it("источник лёг: берём последний снапшот, предупреждение, статус fallback", async () => {
    writeSnapshot("t", "json", "x,y", "2026-12-01");
    const r = await makeSource({ name: "t", ext: "json", fetchRaw: async () => { throw new Error("boom"); }, normalize: norm })();
    expect(r.rows).toBe(2);
    expect(r.warnings[0]).toContain("kb/status.md");
    const run = JSON.parse(readFileSync(join(dir, "ingest_runs.jsonl"), "utf8").trim()) as { status: string };
    expect(run.status).toBe("fallback");
  });
  it("нет снапшота и фолбэка — ошибка и запись failed", async () => {
    await expect(makeSource({ name: "t", ext: "json", fetchRaw: async () => { throw new Error("boom"); }, normalize: norm })()).rejects.toThrow("boom");
    expect(readFileSync(join(dir, "ingest_runs.jsonl"), "utf8")).toContain('"failed"');
  });
  it("нет сети, нет снапшота — файл из data/ (фолбэк)", async () => {
    const r = await makeSource({ name: "t2", ext: "csv", fetchRaw: async () => { throw new Error("offline"); }, fallbackFile: "districts_tashkent.csv", normalize: (raw) => ({ rows: raw.split("\n").slice(1).filter(Boolean), warnings: [] }) })();
    expect(r.rows).toBe(12);
  });
});
