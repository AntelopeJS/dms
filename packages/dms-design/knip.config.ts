import type { KnipConfig } from "knip";

/**
 * The package entry comes from `main` in package.json. The tests import the
 * build output, so they are not part of the analysed project.
 */
const config: KnipConfig = {
  project: ["src/**/*.ts"],
  ignore: ["dist/**"],
};

export default config;
