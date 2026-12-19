import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@nuqta/contracts", "@nuqta/fixtures", "@nuqta/score"],
};
export default config;
