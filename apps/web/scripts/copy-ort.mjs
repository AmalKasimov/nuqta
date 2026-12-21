// ONNX Runtime Web для детектора: модуль и .wasm отдаём со своего домена (public/ort), без CDN.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const dist = dirname(createRequire(import.meta.url).resolve("onnxruntime-web"));
const FILES = [
  "ort.webgpu.min.mjs", "ort.wasm.min.mjs",
  "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm",
  "ort-wasm-simd-threaded.asyncify.mjs", "ort-wasm-simd-threaded.asyncify.wasm",
];
mkdirSync("public/ort", { recursive: true });
for (const f of FILES) copyFileSync(join(dist, f), join("public/ort", f));
console.log("onnxruntime-web copied");
