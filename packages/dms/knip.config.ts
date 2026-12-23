import { antelopeKnipConfig } from "@antelopejs/tooling-configs/knip";
import type { KnipConfig } from "knip";

/**
 * `rethinkdb-ts` is a dev dependency that the RethinkDB test helper requires by name, and no file
 * imports it because its declarations do not compile with this module's `lib`. `icacls` is the Windows system tool that restricts a credential file to its owner.
 * `@playwright/test` serves the `./e2e` export, and this package has no Playwright tests, so its plugin, which would
 * take every `*.test.ts` for one, is off. The data sandbox's worker is a thread entry that `new Worker` loads by path, and the
 * builder's probe child a process `fork` starts by path, so no import reaches either. The preset's `frontend-vue` workspace
 * reads a DMS module's front end, which this package's Vue layer is not, so only its root workspace applies and the
 * `frontend-vue` workspace below describes the layer.
 */
const backend = antelopeKnipConfig({
  entry: [
    "src/mcp/data/sandbox-worker.ts",
    "src/implementations/dms-builder/engine/probe-child.ts",
  ],
  ignoreDependencies: ["rethinkdb-ts"],
  ignoreBinaries: ["icacls"],
});

const LAYERS = [
  "dms-core",
  "dms-ui",
  "dms-layout",
  "dms-auth",
  "dms-onboarding",
];

/**
 * The Vue layer. Its public surface is every file of a layer's `app/` outside `build/`: the dependency-cruiser rules
 * let any other layer import it, DMS modules import it through the `#dms-*` aliases, the DMS auto-imports its
 * `composables`, `utils` and `types`, and it registers its components by name. Knip checks the private `build/`
 * code each layer keeps behind that surface, and the files the front end's entry points reach.
 *
 * - `scripts/*.mjs`: the checks the layer's manifest runs, and the `./checks/*` and `./eslint-plugin` exports.
 * - `customer-file/viewer/main.ts`: the script of the HTML file a customer opens, which the Vite plugin
 *   `build/customer-file-viewer.ts` bundles by path.
 * - `#dms/`: the aliases the DMS loader resolves when it builds the front end; `#shortcuts-aggregated` is the
 *   virtual module its build plugin serves.
 * - `@iconify-json/lucide`: the icon collection the DMS icon server reads from `node_modules` for `i-lucide-*` names.
 * - `unplugin-auto-import`, `unimport`: the auto-import engine of `@antelopejs/dms-frontend`, which the layer's
 *   boundary checks load at the version the DMS builds with. `estree` names the `@types/estree` declarations
 *   ESLint ships, for a JSDoc type of the public-components rule.
 */
const frontend = {
  entry: [
    "dms.frontend.build.ts",
    "dms.email.ts",
    "dms.server.ts",
    "layers/*/app/**",
    "!layers/*/app/build/**",
    "scripts/*.mjs",
  ],
  paths: Object.fromEntries(
    LAYERS.map((layer) => [`#${layer}/*`, [`layers/${layer}/*`]]),
  ),
  ignore: ["tests/fixtures/theming/index.html"],
  ignoreUnresolved: [/^#dms\//, "#shortcuts-aggregated"],
  ignoreDependencies: [
    "@iconify-json/lucide",
    "unplugin-auto-import",
    "unimport",
    "estree",
  ],
  vite: {
    config: [],
    entry: ["layers/dms-ui/app/build/customer-file/viewer/main.ts"],
  },
  vitest: { config: [], entry: ["**/vitest.config.ts", "**/tests/**"] },
};

/**
 * An export used in its own file is live code, so only an export nothing uses is reported. The pages and controllers
 * of `src/pages` and `src/routes` register through their decorators when their barrel loads them, so no file imports
 * their classes by name: only their files and types are checked. The design types of the Vue layer are named by
 * `virtual-dms-design.d.ts`, the ambient declaration of the design plugin's virtual modules, and Knip reads no
 * declaration file.
 */
export default {
  ignoreExportsUsedInFile: true,
  ignoreIssues: {
    "src/pages/**": ["exports"],
    "src/routes/**": ["exports"],
    "frontend-vue/layers/dms-layout/app/build/types/dms-design.ts": ["types"],
  },
  workspaces: {
    ".": { ...backend, playwright: false },
    "frontend-vue": frontend,
  },
} satisfies KnipConfig;
