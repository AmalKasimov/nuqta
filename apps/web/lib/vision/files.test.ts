import { readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

// Размеры в public/cv нужны для процентов загрузки: сменили файл, меняем и число.
const web = join(import.meta.dirname, "../..");
const ort = dirname(createRequire(join(web, "package.json")).resolve("onnxruntime-web/webgpu"));
const code = ["detector.mjs", "files.mjs"].map((f) => readFileSync(join(web, "public/cv", f), "utf8")).join("\n");
const found = [...code.matchAll(/file: "([^"]+)", bytes: (\d+)/g)];

describe("detector files", () => {
  it("lists the models and runtimes", () => expect(found).toHaveLength(8));
  it.each(found.map((m) => [m[1]!, Number(m[2])]))("%s has the size used for progress", (file, bytes) => {
    expect(statSync(join(file.endsWith(".onnx") ? join(web, "public/models") : ort, file)).size).toBe(bytes);
  });
});
