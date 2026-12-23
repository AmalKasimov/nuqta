import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

// Размеры в public/cv/detector.mjs нужны для процентов загрузки: сменили файл, меняем и число.
const web = join(import.meta.dirname, "../..");
const ort = dirname(createRequire(join(web, "package.json")).resolve("onnxruntime-web/webgpu"));
const found = [...readFileSync(join(web, "public/cv/detector.mjs"), "utf8").matchAll(/file: "([^"]+)", bytes: (\d+)/g)];

describe("detector files", () => {
  it("lists three models and two runtimes", () => expect(found).toHaveLength(5));
  it.each(found.map((m) => [m[1]!, Number(m[2])]))("%s has the size used for progress", (file, bytes) => {
    expect(statSync(join(file.endsWith(".onnx") ? join(web, "public/models") : ort, file)).size).toBe(bytes);
  });
});
