import type { KnipConfig } from "knip";

const config: KnipConfig = {
  entry: ["tests/*.test.mjs"],
  project: ["src/**/*.mjs", "tests/**/*.mjs"],
};

export default config;
