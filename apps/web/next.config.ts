import type { NextConfig } from "next";

// Места, шорт-листы, паспорта и карта в обоих режимах считаются из data/ (@nuqta/places) — эти файлы едут в бандл Vercel.
const DATA_FILES = [
  "../../data/grid_500m_tashkent.csv",
  "../../data/grid_500m_tashkent.geojson",
  "../../data/districts_tashkent.csv",
  "../../data/raw/derived/points.json",
  "../../data/raw/derived/cell_population.csv",
  "../../data/raw/derived/streets.json",
  "../../data/raw/derived/houses.json",
  "../../data/rent_snapshot_2026-12-19.json",
];

// Security-заголовки (аудит 20.12, п. 37). CSP под MapLibre + OpenFreeMap: стиль, тайлы, шрифты и спрайты с
// tiles.openfreemap.org (fetch → connect-src, картинки → img-src), воркер свой (/maplibre/*.mjs) и blob: для старых сборок.
// 'wasm-unsafe-eval' — только сборка WebAssembly (детектор на вкладке «Камеры»), eval строк не разрешает.
// Скрипты Next (гидратация) инлайновые → 'unsafe-inline'; 'unsafe-eval' только в dev (React Refresh).
const TILES = "https://tiles.openfreemap.org";
const TELEGRAM_FRAMES = "https://web.telegram.org https://*.web.telegram.org https://telegram.org https://*.telegram.org https://t.me";
const dev = process.env.NODE_ENV !== "production";
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${TILES}`,
  "font-src 'self' data:",
  `connect-src 'self' ${TILES}${dev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "media-src 'self' blob:",
  // Telegram Mini App (docs/10 §B) открывает нас во фрейме веб-клиентов Telegram; остальным встраивание запрещено.
  `frame-ancestors 'self' ${TELEGRAM_FRAMES}`,
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");
const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // X-Frame-Options не шлём: DENY ломает мини-апп, а frame-ancestors в CSP его заменяет.
  // Микрофон — диктовка в поле ввода (Web Speech), геопозиция — «+ → моё место», камера — фото помещения.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self)" },
];

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  transpilePackages: ["@nuqta/contracts", "@nuqta/db", "@nuqta/fixtures", "@nuqta/score", "@nuqta/measure", "@nuqta/places", "@nuqta/ui-kit"],
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
  async rewrites() {
    // /_ds: папка с «_» в App Router приватная, поэтому страница лежит в app/ds.
    return [{ source: "/_ds", destination: "/ds" }];
  },
  outputFileTracingIncludes: { "/api/**": DATA_FILES, "/guides/**": ["../../data/rent_snapshot_2026-12-19.json", "../../data/grid_500m_tashkent.csv"] },
};
export default config;
