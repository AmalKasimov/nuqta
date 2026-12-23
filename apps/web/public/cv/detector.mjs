// Воркер детектора: кадр → YOLO (ONNX Runtime Web) → сырой выход. Работает на устройстве, кадры никуда не отправляются.
// Файл лежит в public и грузится как есть: Turbopack ломает воркеры, которые сами подгружают .wasm (как у MapLibre).
// Точная (YOLO11s) на живых уличных камерах находит вдвое больше людей, чем быстрая на входе 640 (services/cv/README.md).
const MODELS = {
  precise: { file: "yolo11s-960x544-v2.onnx", w: 960, h: 544 },
  fast: { file: "yolo11n-960x544-v2.onnx", w: 960, h: 544 },
  cpu: { file: "yolo11n-640x384-v2.onnx", w: 640, h: 384 },
};
let W, H, canvas, ctx, input;
let ort, session, provider;

/** Связь пропала: модель легче не поможет, об этом надо сказать, а не менять точность молча. */
class NetError extends Error {}
/** Обрываем не по общему времени, а когда столько не пришло ни байта: медленная сеть может честно качать минуты. */
const SILENT_MS = 20_000;
async function download(url) {
  const stop = new AbortController();
  let timer;
  const heard = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stop.abort(), SILENT_MS);
  };
  heard();
  try {
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok) throw new Error(`model ${res.status}`);
    const parts = [];
    let size = 0;
    for (const reader = res.body.getReader(); ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      heard();
      parts.push(value);
      size += value.length;
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const x of parts) {
      all.set(x, at);
      at += x.length;
    }
    return all;
  } catch (e) {
    if (e instanceof TypeError || stop.signal.aborted) throw new NetError("network");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}
const load = (url) => download(url).catch((e) => {
  if (e instanceof NetError) return download(url);
  throw e;
});

async function open(kind, model) {
  ({ w: W, h: H } = model);
  canvas = new OffscreenCanvas(W, H);
  ctx = canvas.getContext("2d", { willReadFrequently: true });
  input = new Float32Array(3 * W * H);
  ort = await import(kind === "webgpu" ? "/ort/ort.webgpu.min.mjs" : "/ort/ort.wasm.min.mjs");
  ort.env.wasm.wasmPaths = "/ort/";
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  const s = await ort.InferenceSession.create(await load(`/models/${model.file}`), { executionProviders: [kind], graphOptimizationLevel: "all" });
  // Прогрев: первый проход компилирует шейдеры; если видеокарта не справилась — узнаем здесь, а не на живом кадре.
  await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, H, W]) });
  return s;
}

/** Медиана трёх проходов: видеокарта, которой точная модель тяжела, получает быструю. */
const SLOW_MS = 150;
async function speed() {
  const ms = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    const res = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, H, W]) });
    await res[session.outputNames[0]].getData();
    ms.push(performance.now() - t0);
  }
  return ms.sort((a, b) => a - b)[1];
}

async function init(want) {
  const gpu = await navigator.gpu?.requestAdapter().catch(() => null);
  if (gpu) {
    for (const quality of want === "precise" ? ["precise", "fast"] : ["fast"]) {
      try {
        session = await open("webgpu", MODELS[quality]);
        provider = "webgpu";
        if (quality === "fast" || (await speed()) <= SLOW_MS) return quality;
        await session.release();
      } catch (e) {
        if (e instanceof NetError) throw e;
        /* не хватило памяти видеокарты — модель легче, затем процессор */
      }
    }
  }
  session = await open("wasm", MODELS.cpu);
  provider = "wasm";
  return "fast";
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
      const quality = await init(e.data.quality === "precise" ? "precise" : "fast");
      self.postMessage({ type: "ready", provider, quality, input: { w: W, h: H } });
    } else {
      const t0 = performance.now();
      const { data, n } = await run(e.data.bitmap);
      self.postMessage({ type: "result", id: e.data.id, data, n, ms: performance.now() - t0 }, [data.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: "error", id: e.data.id, message: String(err?.message ?? err) });
  }
};
