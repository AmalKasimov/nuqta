// Реестр источников docs/07 §A (A1–A20). Каждый пишет снапшот в data/raw/<source>/<дата> и строку в ingest_runs.
export type IngestResult = { rows: number; warnings: string[] };
export type IngestFn = () => Promise<IngestResult>;

export const sources: Record<string, IngestFn> = {};
