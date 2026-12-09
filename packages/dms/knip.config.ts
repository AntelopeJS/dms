import { antelopeKnipConfig } from "@antelopejs/tooling-configs/knip";

/**
 * `rethinkdb-ts` is a dev dependency that the RethinkDB test helper requires by name, and no file
 * imports it because its declarations do not compile with this module's `lib`. `icacls` is the Windows system tool that restricts a credential file to its owner.
 * `@playwright/test` serves the `./e2e` export, and this package has no Playwright tests, so its plugin, which would
 * take every `*.test.ts` for one, is off. The data sandbox's worker is a thread entry that `new Worker` loads by path, so no
 * import reaches it. The preset's `frontend-vue` workspace reads a DMS module's front end, which this package's Vue layer is not, so only its root workspace applies.
 */
const preset = antelopeKnipConfig({
  entry: ["src/mcp/data/sandbox-worker.ts"],
  ignoreDependencies: ["@types/mocha", "rethinkdb-ts"],
  ignoreBinaries: ["icacls"],
});

export default Object.assign(preset.workspaces?.["."] ?? preset, {
  playwright: false,
});
