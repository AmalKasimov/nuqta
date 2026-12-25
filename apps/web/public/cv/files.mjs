// Общее для воркеров распознавания (detector.mjs, cars.mjs): загрузка файлов и их хранилище в браузере.
/** Модель марок (cars.mjs). Новая модель — всегда новое имя. */
export const CARS = { file: "cars-v1.onnx", bytes: 22318263 };
/** Возраст (cars.mjs, флаг NEXT_PUBLIC_AGE). */
export const AGE = { file: "age-v2.onnx", bytes: 8622162 };
export const engineUrl = (ort, file) => `/ort/${file}?v=${ort.env.versions.web}`;

/** Связь пропала: модель легче не поможет, об этом надо сказать, а не менять точность молча. */
export class NetError extends Error {}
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
export const STORE = "nuqta-cv";
export async function load(url, size, onBytes) {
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
