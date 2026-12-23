// Воркер детектора: кадр → YOLO (ONNX Runtime Web) → сырой выход. Работает на устройстве, кадры никуда не отправляются.
// Файл лежит в public и грузится как есть: Turbopack ломает воркеры, которые сами подгружают .wasm (как у MapLibre).
// Точная (YOLO11s) на живых уличных камерах находит вдвое больше людей, чем быстрая на входе 640 (services/cv/README.md).
// Файлы остаются в хранилище браузера (STORE), поэтому новая модель — всегда новое имя.
// bytes — размер на диске: сервер сжимает ответ, и по его заголовку долю загрузки не узнать (files.test.ts сверяет).
// w и h — вход для кадра 16:9; под другой кадр меняем форму, а не размер (shape).
const MODELS = {
  precise: { file: "yolo11s-v3.onnx", bytes: 19224667, w: 960, h: 544 },
  fast: { file: "yolo11n-v3.onnx", bytes: 5569158, w: 960, h: 544 },
  cpu: { file: "yolo11n-v3.onnx", bytes: 5569158, w: 640, h: 384 },
};
const RUNTIME = {
  webgpu: { script: "ort.webgpu.min.mjs", file: "ort-wasm-simd-threaded.asyncify.wasm", bytes: 28747738 },
  wasm: { script: "ort.wasm.min.mjs", file: "ort-wasm-simd-threaded.wasm", bytes: 14848852 },
};
let W, H, area, ctx, input;
let ort, session, provider;

/** Связь пропала: модель легче не поможет, об этом надо сказать, а не менять точность молча. */
class NetError extends Error {}
/** Обрываем не по общему времени, а когда столько не пришло ни байта: медленная сеть может честно качать минуты. */
const SILENT_MS = 20_000;
async function download(url, onBytes) {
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
      onBytes(size);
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
/** Своё хранилище, а не кеш страниц: файл в 28 МБ браузер туда не берёт и качает при каждом запуске. */
const STORE = "nuqta-cv";
async function load(url, size, onBytes) {
  // Хранилища может не быть (приватное окно) или в нём нет места: тогда просто качаем.
  const store = await self.caches?.open(STORE).catch(() => null);
  const kept = await store?.match(url).then((x) => x?.arrayBuffer()).catch(() => null);
  if (kept?.byteLength === size) {
    onBytes(size);
    return new Uint8Array(kept);
  }
  const bytes = await download(url, onBytes).catch((e) => {
    if (e instanceof NetError) return download(url, onBytes);
    throw e;
  });
  if (bytes.length === size) await store?.put(url, new Response(bytes)).catch(() => undefined);
  return bytes;
}
/** Файлы прошлых версий больше не понадобятся. */
async function sweep(urls) {
  const store = await self.caches?.open(STORE);
  for (const q of (await store?.keys()) ?? []) if (!urls.includes(new URL(q.url).pathname + new URL(q.url).search)) await store.delete(q);
}
/** Доля загрузки по всем файлам сразу. Шлём, когда сменился процент, а не на каждый кусок. */
function progress(total) {
  const got = {};
  let shown = -1;
  return (name) => (bytes) => {
    got[name] = bytes;
    const pct = Math.min(100, Math.floor((Object.values(got).reduce((a, b) => a + b, 0) / total) * 100));
    if (pct === shown) return;
    shown = pct;
    self.postMessage({ type: "progress", pct });
  };
}

/** Форм входа за сеанс две-три (кадр и два взгляда мельче, после поворота телефона ещё три): держим готовыми. */
const forms = new Map();
function resize(w, h) {
  if (w === W && h === H) return;
  const key = `${w}x${h}`;
  const form = forms.get(key) ?? { ctx: new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true }), input: new Float32Array(3 * w * h) };
  forms.delete(key);
  forms.set(key, form);
  if (forms.size > 6) forms.delete(forms.keys().next().value);
  W = w;
  H = h;
  ({ ctx, input } = form);
}
/**
 * Вход той же площади, но в форме кадра. Вертикальное видео телефона во входе 960×544 сжималось втрое, и лёгкая модель
 * видела 63% людей вместо 80% при той же работе (services/cv/README.md). Стороны кратны 32: так устроена сеть.
 */
function shape(w, h, area) {
  const ratio = Math.min(2, Math.max(0.5, w / h));
  const side = (x) => Math.max(32, Math.round(x / 32) * 32);
  return [side(Math.sqrt(area * ratio)), side(Math.sqrt(area / ratio))];
}

async function open(kind, model) {
  area = model.w * model.h;
  resize(model.w, model.h);
  const runtime = RUNTIME[kind];
  const before = ort;
  ort = await import(`/ort/${runtime.script}`);
  ort.env.wasm.wasmPaths = "/ort/";
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  // Движок и модель качаем вместе: сам движок начал бы загрузку только после модели.
  const started = ort === before; // вторая модель на том же движке: он уже запущен
  const part = progress(model.bytes + (started ? 0 : runtime.bytes));
  const engineUrl = (x) => `/ort/${x.file}?v=${ort.env.versions.web}`;
  const [bytes, wasm] = await Promise.all([
    load(`/models/${model.file}`, model.bytes, part("model")),
    started ? null : load(engineUrl(runtime), runtime.bytes, part("runtime")),
  ]);
  if (wasm) ort.env.wasm.wasmBinary = wasm;
  void sweep([...Object.values(MODELS).map((x) => `/models/${x.file}`), ...Object.values(RUNTIME).map(engineUrl)]).catch(() => undefined);
  const s = await ort.InferenceSession.create(bytes, { executionProviders: [kind], graphOptimizationLevel: "all", logSeverityLevel: 3 });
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

/** scale — во сколько раз мельче обычного входа смотрим. */
async function look(bitmap, scale) {
  resize(...shape(bitmap.width, bitmap.height, area / scale ** 2));
  const k = Math.min(W / bitmap.width, H / bitmap.height);
  const w = bitmap.width * k, h = bitmap.height * k;
  ctx.fillStyle = "rgb(114,114,114)"; // tokens-ok: поля входа YOLO, не интерфейс
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(bitmap, (W - w) / 2, (H - h) / 2, w, h);
  const px = ctx.getImageData(0, 0, W, H).data;
  const n = W * H;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    input[i] = px[j] / 255;
    input[n + i] = px[j + 1] / 255;
    input[2 * n + i] = px[j + 2] / 255;
  }
  const res = await session.run({ [session.inputNames[0]]: new ort.Tensor("float32", input, [1, 3, H, W]) });
  const out = res[session.outputNames[0]];
  return { data: new Float32Array(await out.getData()), n: out.dims[2], input: { w: W, h: H } };
}
/** Обычный проход и мелкие: машину вплотную видно только издали (lib/vision/hide.ts). Мелкий не удался — null, кадр не теряем. */
async function run(bitmap, scales) {
  const main = await look(bitmap, 1);
  const looks = [];
  for (const s of scales) looks.push(await look(bitmap, s).catch(() => null));
  bitmap.close();
  return { ...main, looks };
}

self.onmessage = async (e) => {
  try {
    if (e.data.type === "init") {
      const quality = await init(e.data.quality === "precise" ? "precise" : "fast");
      self.postMessage({ type: "ready", provider, quality });
    } else {
      const t0 = performance.now();
      const r = await run(e.data.bitmap, e.data.scales);
      self.postMessage({ type: "result", id: e.data.id, ...r, ms: performance.now() - t0 }, [r, ...r.looks].filter(Boolean).map((x) => x.data.buffer));
    }
  } catch (err) {
    self.postMessage({ type: "error", id: e.data.id, message: String(err?.message ?? err) });
  }
};
