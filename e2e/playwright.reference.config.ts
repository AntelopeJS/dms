import { defineConfig } from "@playwright/test";
import { e2eConfig } from "@antelopejs/dms/e2e";

/**
 * The browser `e2e/reference/run.mjs` starts in a container, whose pixels are
 * the same on every machine. A browser launched here draws them with the
 * host's own fonts and rasterizer, so the baselines refuse it.
 */
const browser = process.env.DMS_REFERENCE_BROWSER;
if (!browser) {
  throw new Error(
    "DMS_REFERENCE_BROWSER is not set: run the reference check with `pnpm run reference`, which starts the browser its baselines were drawn in",
  );
}

/** The reference check: no retry, since a pixel check that passes on a retry draws different pixels from one run to the next. */
const config = defineConfig(e2eConfig(), {
  testDir: "reference",
  outputDir: "test-results-reference",
  snapshotPathTemplate: "{testDir}/baselines/{arg}{ext}",
  retries: 0,
  expect: {
    toHaveScreenshot: { stylePath: "./reference/hide-overlays.css" },
  },
  reporter: process.env.CI
    ? [
        ["list"],
        ["github"],
        [
          "html",
          { open: "never", outputFolder: "playwright-report-reference" },
        ],
      ]
    : [["list"]],
  use: {
    connectOptions: { wsEndpoint: browser, exposeNetwork: "<loopback>" },
  },
});

export default config;
