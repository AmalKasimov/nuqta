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

const config: NextConfig = {
  transpilePackages: ["@nuqta/contracts", "@nuqta/db", "@nuqta/fixtures", "@nuqta/score", "@nuqta/measure", "@nuqta/places", "@nuqta/ui-kit"],
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
  async rewrites() {
    // /_ds: папка с «_» в App Router приватная, поэтому страница лежит в app/ds.
    return [{ source: "/_ds", destination: "/ds" }];
  },
  outputFileTracingIncludes: { "/api/**": DATA_FILES },
};
export default config;
