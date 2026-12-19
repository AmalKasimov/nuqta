import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildSeedSql, SEED_PATH } from "./seed";

describe("supabase/seed.sql", () => {
  it("is up to date with packages/fixtures and data/ (run: pnpm -C packages/db gen:seed)", () => {
    expect(readFileSync(SEED_PATH, "utf8")).toBe(buildSeedSql());
  });
});
