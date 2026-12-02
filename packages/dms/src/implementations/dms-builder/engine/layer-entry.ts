export const ENTRY_FILE = "dms.frontend.ts";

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
