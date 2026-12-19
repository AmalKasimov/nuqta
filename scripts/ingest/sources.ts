// Реестр источников docs/07 §A. Каждый пишет снапшот в data/raw/<source>/<дата>.*.gz и строку ingest_runs
// (без БД — data/raw/ingest_runs.jsonl). Источник лёг — берётся последний снапшот, затем файл из data/.
import { httpGet, makeSource, type IngestResult } from "./lib";
import {
  housingByDistrict, impliedRate, normalizeAtms, normalizeHousing, normalizeKindergartens, normalizeMvdCameras,
  normalizeOverturePlaces, normalizeRent, normalizeSiat, normalizeWeather, parseOlxPages, siatFileUrl, type OlxOffer,
} from "./normalize";

export type { IngestResult };
export type IngestFn = () => Promise<IngestResult>;

const egovUrl = (id: string): string => `https://data.egov.uz/apiData/MainData/GetByFile?id=${id}&fileType=1&tableType=2&lang=1`;

/** SIAT: сначала метаданные (ссылка на файл), потом сам файл. */
const siatFetch = (id: string) => async (): Promise<string> => httpGet(siatFileUrl(await httpGet(`https://api.siat.stat.uz/sdmx/${id}/table/download/?download_format=json`)));
const siat = (id: string, fallbackFile?: string): IngestFn =>
  makeSource({ name: `siat_${id}`, ext: "json", fetchRaw: siatFetch(id), ...(fallbackFile ? { fallbackFile } : {}), normalize: (raw) => normalizeSiat(id, raw) });

/** Курс ЦБ UZS/USD; нет ответа — null (тогда неявный курс из объявлений в у.е.). */
async function cbuRate(): Promise<number | null> {
  try {
    const j = JSON.parse(await httpGet("https://cbu.uz/ru/arkhiv-kursov-valyut/json/USD/", { retries: 1 })) as { Rate: string }[];
    const r = Number(j[0]?.Rate);
    return Number.isFinite(r) && r > 1000 ? r : null;
  } catch {
    return null;
  }
}

/** Страницы OLX до лимита выдачи 1 000 (limit=40). Сырьё снапшота: JSON-массив страниц + курс. */
async function olxFetch(category: number): Promise<string> {
  const pages: string[] = [];
  for (let offset = 0; offset < 1000; offset += 40) {
    const page = await httpGet(`https://www.olx.uz/api/v1/offers/?category_id=${category}&region_id=5&limit=40&offset=${offset}`, { retries: 1 });
    pages.push(page);
    if ((JSON.parse(page) as { data?: unknown[] }).data?.length === 0) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  return JSON.stringify({ fetchedAt: new Date().toISOString(), uzsPerUsd: await cbuRate(), pages });
}
function olxParse(raw: string): { offers: OlxOffer[]; rate: number; warnings: string[] } {
  const j = JSON.parse(raw) as { uzsPerUsd: number | null; pages: string[] };
  const offers = parseOlxPages(j.pages);
  const warnings: string[] = [];
  let rate = j.uzsPerUsd;
  if (rate === null) {
    rate = impliedRate(offers) ?? 12_100;
    warnings.push(`курс ЦБ недоступен, взят неявный курс из объявлений: ${Math.round(rate)} UZS/USD`);
  }
  return { offers, rate, warnings };
}

export const sources: Record<string, IngestFn> = {
  // A1 население районов; A3 торговля, МСБ, зарплаты (итог уже в data/districts_tashkent.csv — это его фолбэк)
  siat_246: siat("246", "districts_tashkent.csv"),
  siat_2157: siat("2157", "districts_tashkent.csv"),
  siat_2166: siat("2166", "districts_tashkent.csv"),
  siat_264: siat("264", "districts_tashkent.csv"),
  siat_3518: siat("3518", "districts_tashkent.csv"),
  siat_3377: siat("3377", "districts_tashkent.csv"),
  // A5 / A6 / A7
  egov_cameras: makeSource({ name: "egov_cameras", ext: "json", fetchRaw: () => httpGet(egovUrl("62735473d44f5eea297cef3d")), normalize: normalizeMvdCameras }),
  egov_atms: makeSource({ name: "egov_atms", ext: "json", fetchRaw: () => httpGet(egovUrl("664af8be2f776a551cd0b845")), normalize: normalizeAtms }),
  egov_kindergartens: makeSource({
    name: "egov_kindergartens",
    ext: "json",
    fetchRaw: async () => JSON.stringify([...(JSON.parse(await httpGet(egovUrl("6107f0572a2e256d868e8766"))) as unknown[]), ...(JSON.parse(await httpGet(egovUrl("6107f0922a2e256d868e8768"))) as unknown[])]),
    normalize: normalizeKindergartens,
  }),
  // A11: Overture places — выгрузка из S3 (DuckDB) тяжёлая, берём готовый CSV релиза 2026-12-16
  overture_places: makeSource({
    name: "overture_places",
    ext: "csv",
    fetchRaw: async () => {
      throw new Error("онлайн-выгрузка Overture (S3/DuckDB) не включена; используется data/overture_places_tashkent_all.csv");
    },
    fallbackFile: "overture_places_tashkent_all.csv",
    normalize: normalizeOverturePlaces,
  }),
  // A17 аренда коммерции, A18 жильё (цены продажи → $/м² по районам)
  olx_rent: makeSource({
    name: "olx_rent",
    ext: "json",
    fetchRaw: () => olxFetch(11),
    normalize: (raw) => {
      const { offers, rate, warnings } = olxParse(raw);
      const r = normalizeRent(offers, rate);
      return { rows: r.rows, warnings: [...warnings, ...r.warnings] };
    },
  }),
  olx_housing: makeSource({
    name: "olx_housing",
    ext: "json",
    fetchRaw: () => olxFetch(13),
    normalize: (raw) => {
      const { offers, rate, warnings } = olxParse(raw);
      const r = normalizeHousing(offers, rate);
      const agg = housingByDistrict(r.rows);
      return { rows: r.rows, warnings: [...warnings, ...r.warnings, `$/м² по районам (медиана): ${agg.map((a) => `${a.district} ${a.medianUsdPerM2} (n=${a.listings})`).join(", ")}`] };
    },
  }),
  // A19 погода (Open-Meteo archive, последние 365 дней, точка 41.31 / 69.28)
  open_meteo: makeSource({
    name: "open_meteo",
    ext: "json",
    fetchRaw: () => {
      const end = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10); // архив отстаёт на ~5 дней
      const start = new Date(Date.now() - 371 * 864e5).toISOString().slice(0, 10);
      return httpGet(`https://archive-api.open-meteo.com/v1/archive?latitude=41.31&longitude=69.28&hourly=temperature_2m,precipitation&start_date=${start}&end_date=${end}&timezone=Asia%2FTashkent`);
    },
    normalize: normalizeWeather,
  }),
};
