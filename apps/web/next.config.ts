import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@nuqta/contracts", "@nuqta/db", "@nuqta/fixtures", "@nuqta/score"],
  // /api/map/* в режиме fixtures читает data/ с диска — включаем файлы в бандл Vercel.
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
  outputFileTracingIncludes: {
    "/api/map/*": ["../../data/grid_500m_tashkent.geojson", "../../data/grid_500m_tashkent.csv", "../../data/districts_tashkent.csv"],
  },
};
export default config;
