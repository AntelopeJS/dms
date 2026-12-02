/** The layer's entry, the one file every frontend module has. */
export const ENTRY_FILE = "dms.frontend.ts";

/**
 * Source of the entry the builder scaffolds: a frontend module that
 * registers nothing yet. The design system needs no import here: the DMS
 * reads it from `design/`.
 */
export const SCAFFOLD_ENTRY_SOURCE = `import type { DmsFrontendModule } from "#dms/frontend-module";

/**
 * The project's frontend layer, loaded above the DMS. It registers the
 * project's own components, pages and plugins.
 */
const projectFrontend: DmsFrontendModule = {
  setup() {},
};

export default projectFrontend;
`;
