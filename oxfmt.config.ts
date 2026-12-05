import { antelopeFmtPreset } from "@antelopejs/tooling-configs/oxc/fmt";

/** The catalog, the mockup schema and ESLint's suppression budgets are generated; Vue files retain their existing Prettier setup; the journeys and their helpers keep the layout they had in the verify skill. */
export default antelopeFmtPreset({
  ignorePatterns: [
    "**/*.md",
    "packages/dms/frontend-vue/**",
    "**/*.vue",
    "packages/dms/docs-data/blocks.json",
    "packages/dms/data/mockup-spec.schema.json",
    "packages/dms-design/tests/fixtures/*.css",
    "packages/dms-design/tests/fixtures/imports/**",
    "**/eslint-suppressions.json",
    "e2e/journeys/**",
    "e2e/*.mjs",
  ],
  sortPackageJson: false,
});
