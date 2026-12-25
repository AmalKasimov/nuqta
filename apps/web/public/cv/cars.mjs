// Воркер марок и возраста: вырезка машины или человека → доли по классам (services/cv/export_cars.py, export_age.py). Отдельно от детектора: сломается или
// задумается — людей и машины считаем как прежде. Вырезка живёт только в памяти до ответа.
import { AGE, CARS, engineUrl, load } from "./files.mjs";

const SIDE = 224;
const RUNTIME = {
  webgpu: { script: "ort.webgpu.min.mjs", file: "ort-wasm-simd-threaded.asyncify.wasm", size: 28747738 },
  wasm: { script: "ort.wasm.min.mjs", file: "ort-wasm-simd-threaded.wasm", size: 14848852 },
};
let ort, session, model;

async function open(kind) {
  const runtime = RUNTIME[kind];
  ort = await import(`/ort/${runtime.script}`);
  ort.env.wasm.wasmPaths = "/ort/";
  ort.env.wasm.numThreads = 1;
  const quiet = () => undefined;
  const [bytes, wasm] = await Promise.all([load(`/models/${model.file}`, model.bytes, quiet), load(engineUrl(ort, runtime.file), runtime.size, quiet)]);
  ort.env.wasm.wasmBinary = wasm;
  session = await ort.InferenceSession.create(bytes, { executionProviders: [kind], graphOptimizationLevel: "all", logSeverityLevel: 3 });
  await read(new Float32Array(3 * SIDE * SIDE)); // прогрев
}
async function read(input) {
  const res = await session.run({ image: new ort.Tensor("float32", input, [1, 3, SIDE, SIDE]) });
  const share = await res.share.getData();
  let best = 0;
  for (let i = 1; i < share.length; i++) if (share[i] > share[best]) best = i;
  return { best, conf: share[best], share };
}

self.onmessage = async (e) => {
  try {
    if (e.data.type === "init") {
      model = e.data.model === "age" ? AGE : CARS;
      const gpu = await navigator.gpu?.requestAdapter().catch(() => null);
      let provider = gpu ? "webgpu" : "wasm";
      try {
        await open(provider);
      } catch (err) {
        if (provider === "wasm") throw err;
        await open((provider = "wasm"));
      }
      self.postMessage({ type: "ready", provider });
    } else {
      const t0 = performance.now();
      const r = await read(e.data.input);
      self.postMessage({ type: "result", id: e.data.id, ...r, ms: performance.now() - t0 });
    }
  } catch (err) {
    self.postMessage({ type: "error", message: String(err?.message ?? err) });
  }
};
