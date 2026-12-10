import { antelopeKnipConfig } from "@antelopejs/tooling-configs/knip";
import type { KnipConfig } from "knip";

const preset = antelopeKnipConfig({
  entry: ["checks/*.{mjs,cjs}"],
  project: ["checks/*.{mjs,cjs}"],
  ignoreDependencies: ["vue"],
});

const SCRIPT_BLOCK = /<script\b[^>]*>([\s\S]*?)<\/script>/g;

/**
 * The script blocks of a single-file component. Knip's Vue plugin compiles `.vue` files only in a workspace that
 * lists `vue`, and a DMS module's front end lists none: the DMS supplies Vue, as it does `vite`.
 */
function vueScripts(source: string): string {
  return [...source.matchAll(SCRIPT_BLOCK)]
    .map(([, script]) => script)
    .join(";\n");
}

/**
 * An export used in its own file is live code, so only an export nothing uses is reported. The playground's backend
 * is a demo module whose exports are registrations: pages, controllers, modules and menu sections its barrel loads
 * for their decorators and calls, so no file imports them by name. The profile enums are the value domain of a
 * stored column, so a member the demo never names still holds rows. `vue-tsc` runs from the DMS Vue layer, through
 * `pnpm --dir ../frontend-vue exec`, and `@vue-flow/core` is a dependency of that layer, which a module's front end
 * resolves from the DMS install. `checks/` holds the playground's own lint config and tests, and its raw-sources
 * check loads Vue's SFC compiler from the DMS Vue layer by path.
 */
export default {
  ...preset,
  ignoreExportsUsedInFile: true,
  ignoreIssues: {
    "src/**": ["exports"],
    "src/form/profile-database.ts": ["enumMembers"],
  },
  ignoreBinaries: ["vue-tsc"],
  compilers: { ...preset.compilers, vue: vueScripts },
  workspaces: {
    ...preset.workspaces,
    "frontend-vue": {
      ...preset.workspaces?.["frontend-vue"],
      ignoreDependencies: ["vue", "vite", "@vue-flow/core"],
    },
  },
} satisfies KnipConfig;
