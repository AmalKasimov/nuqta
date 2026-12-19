// MapLibre 6 грузит воркер как отдельный .mjs; бандлер (Turbopack) его ломает ("Worker failed to load").
// Копируем воркер в public/maplibre/ и указываем путь через setWorkerUrl (MapViewInner).
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const dist = join(dirname(require.resolve("maplibre-gl/package.json")), "dist");
mkdirSync("public/maplibre", { recursive: true });
copyFileSync(join(dist, "maplibre-gl-worker.mjs"), "public/maplibre/maplibre-gl-worker.mjs");
console.log("maplibre worker copied");
