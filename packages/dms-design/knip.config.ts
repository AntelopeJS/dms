import type { KnipConfig } from "knip";

const config: KnipConfig = {
  entry: ["tests/*.test.mjs"],
  project: ["src/**/*.ts", "tests/**/*.mjs"],
};

export default config;
