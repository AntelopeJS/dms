import { fileURLToPath } from "node:url";
import { test } from "./fixtures.mjs";
import { loadJourneys } from "./journey-load.mjs";
import { declareSuite, declaredSuite, suiteJourneys } from "./suite.mjs";
import {
  journeysFile,
  loadSuiteConfig,
  weightsFile,
} from "./journeys-config.mjs";

export * from "./fixtures.mjs";

/**
 * @typedef {import("./journey.mjs").JourneyContext} Ctx What a journey drives the run through
 * @typedef {import("./tab.mjs").Tab} Tab A browser tab of a journey
 * @typedef {import("./journey.mjs").Check} Check A check a journey records: `name` is what `knownFailures` lists, `detail` what was observed
 * @typedef {import("./journey-load.mjs").Journey} Journey A journey a feature's module exports
 * @typedef {import("./suite.mjs").SuiteOptions} SuiteOptions What a journeys suite runs
 * @typedef {import("./journeys-config.mjs").JourneysConfig} JourneysConfig The default export of `e2e/journeys.config.ts`
 */

const WEIGHTED_SHARDS = fileURLToPath(
  new URL("weighted-shards.mjs", import.meta.url),
);
const MINUTE = 60_000;
const CI = Boolean(process.env.CI);
const DEFAULT_WORKERS = 2;

/**
 * The workers a suite runs on: the positive integer `DMS_E2E_WORKERS`
 * holds, two when it is unset or empty.
 *
 * @param {string | undefined} value The value of `DMS_E2E_WORKERS`
 * @returns {number} The workers
 * @throws When the value is set and is no positive integer
 */
function suiteWorkers(value) {
  if (!value) return DEFAULT_WORKERS;
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(
      `DMS_E2E_WORKERS expects a positive integer, got ${JSON.stringify(value)}`,
    );
  }
  return Number(value);
}

/**
 * The Playwright config of a suite: two workers, or as many as
 * `DMS_E2E_WORKERS` says, each against a run of its
 * own that the global setup starts (one worker when `DMS_E2E_RUN` names
 * the run to drive), one retry on every event, which reports a pass on retry
 * as flaky, a test timeout of 15 minutes, above the kit's own waits,
 * `forbidOnly` when `CI` is set, the CI reporters, and the weighted-shards
 * reporter that cuts `--shard` by the seconds in the `test-weights.json`
 * beside the journeys config. It is plain Playwright config, so
 * `defineConfig(e2eConfig(), overrides)` adjusts it.
 * The suite's journeys come from `e2e/journeys.config.ts` and
 * `e2e/journeys/`, or the journeys config `config` names and the
 * `journeys/` folder beside it.
 * `frontend: "dev"` serves the run's dashboard with `ajs dms dev` and
 * registers only the journeys that set `frontend: "dev"`, which every other
 * suite leaves out; its test output and report folders end in `-dev`. The
 * config hands the suite to the fixtures as the worker option `dmsSuite`.
 *
 * @param {SuiteOptions} [options] The suite
 * @returns {import("@playwright/test").PlaywrightTestConfig} The config
 * @throws When `DMS_E2E_WORKERS` is set and is no positive integer
 */
export function e2eConfig(options = {}) {
  const suite = declareSuite(options);
  const suffix = options.frontend === "dev" ? "-dev" : "";
  return {
    testDir: ".",
    testMatch: /\.spec\.ts$/,
    outputDir: `test-results${suffix}`,
    fullyParallel: true,
    workers: process.env.DMS_E2E_RUN
      ? 1
      : suiteWorkers(process.env.DMS_E2E_WORKERS),
    retries: 1,
    forbidOnly: CI,
    timeout: 15 * MINUTE,
    globalSetup: fileURLToPath(new URL("global-setup.mjs", import.meta.url)),
    reporter: [
      ...(CI
        ? [
            ["list"],
            ["github"],
            [
              "html",
              { open: "never", outputFolder: `playwright-report${suffix}` },
            ],
            ["json", { outputFile: `playwright-report${suffix}/results.json` }],
          ]
        : [["list"]]),
      [
        WEIGHTED_SHARDS,
        { weights: weightsFile(process.cwd(), options.config) },
      ],
    ],
    use: { trace: "retain-on-failure", dmsSuite: suite },
    projects: [{ name: "chromium" }],
  };
}

/**
 * Registers the journeys of the suite its config declared: those of the
 * journeys config that its `frontend` serves, the config's `smoke`
 * feature first, then the other features in order, and those marked
 * `last` after all others; with `DMS_E2E_SHUFFLE` set, the journeys not
 * marked `last` in the order its seed draws. One test per journey, named by its id under its
 * feature's name, with the
 * journey's `tag` and its title and entry point as annotations. Each test
 * drives its journey through the `dms` fixture, prepared with the
 * journey's `database`, `onboard`, `backend` and `standby` and judged
 * against its `knownFailures`.
 *
 * @returns {Promise<void>}
 * @throws When a feature has no journeys module, or two journeys share an id
 */
export async function registerJourneys() {
  const suite = declaredSuite();
  const config = await loadSuiteConfig(process.cwd(), suite.config);
  const features = await Promise.all(
    config.features.map(async (name) => ({
      name,
      journeys: await loadJourneys(journeysFile(config, name)),
    })),
  );
  const journeys = suiteJourneys(
    features,
    suite.frontend,
    config.smoke,
    process.env.DMS_E2E_SHUFFLE || undefined,
  );
  for (const { feature, journey } of journeys) {
    const annotation = [
      { type: "title", description: journey.title },
      { type: "entry point", description: journey.entryPoint },
    ];
    test.describe(feature, () => {
      test.use({
        dmsOptions: {
          database: journey.database,
          onboard: journey.onboard,
          backend: journey.backend,
          standby: journey.standby,
          knownFailures: journey.knownFailures,
        },
      });
      test(journey.id, { tag: journey.tag, annotation }, ({ dms }) =>
        dms.drive(journey.run),
      );
    });
  }
}
