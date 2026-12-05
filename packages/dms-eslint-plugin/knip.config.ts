import type { KnipConfig } from "knip";

const config: KnipConfig = {
  entry: ["tests/*.test.mjs", "bin/*.mjs"],
  project: ["bin/**/*.mjs", "src/**/*.mjs", "tests/**/*.mjs"],
};

export default config;
