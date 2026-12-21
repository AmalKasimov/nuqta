// Воркер детектора: кадр → YOLO (ONNX Runtime Web) → сырой выход. Работает на устройстве, кадры никуда не отправляются.
// Файл лежит в public и грузится как есть: Turbopack ломает воркеры, которые сами подгружают .wasm (как у MapLibre).
const W = 640, H = 384;
let ort, session, provider;
const canvas = new OffscreenCanvas(W, H);
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const input = new Float32Array(3 * W * H);

async function open(kind) {
  ort = await import(kind === "webgpu" ? "/ort/ort.webgpu.min.mjs" : "/ort/ort.wasm.min.mjs");
  ort.env.wasm.wasmPaths = "/ort/";
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  const s = await ort.InferenceSession.create("/models/yolo11n-640x384.onnx", { executionProviders: [kind], graphOptimizationLevel: "all" });
  // Прогрев: первый проход компилирует шейдеры; если видеокарта не справилась — узнаем здесь, а не на живом кадре.
  await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, H, W]) });
  return s;
}

async function init() {
  const gpu = await navigator.gpu?.requestAdapter().catch(() => null);
  if (gpu) {
    try {
      session = await open("webgpu");
      provider = "webgpu";
      return;
    } catch { /* ниже — процессор */ }
  }
  session = await open("wasm");
  provider = "wasm";
}

async function run(bitmap) {
  const k = Math.min(W / bitmap.width, H / bitmap.height);
  const w = bitmap.width * k, h = bitmap.height * k;
  ctx.fillStyle = "rgb(114,114,114)"; // tokens-ok: поля входа YOLO, не интерфейс
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bitmap, (W - w) / 2, (H - h) / 2, w, h);
  bitmap.close();
  const px = ctx.getImageData(0, 0, W, H).data;
  const n = W * H;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    input[i] = px[j] / 255;
    input[n + i] = px[j + 1] / 255;
    input[2 * n + i] = px[j + 2] / 255;
  }
  const res = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, H, W]) });
  const out = res[session.outputNames[0]];
  return { data: new Float32Array(await out.getData()), n: out.dims[2] };
}

self.onmessage = async (e) => {
  try {
    if (e.data.type === "init") {
      await init();
      self.postMessage({ type: "ready", provider });
    } else {
      const t0 = performance.now();
      const { data, n } = await run(e.data.bitmap);
      self.postMessage({ type: "result", id: e.data.id, data, n, ms: performance.now() - t0 }, [data.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", id: e.data.id, message: String(err?.message ?? err) });
  }
};
