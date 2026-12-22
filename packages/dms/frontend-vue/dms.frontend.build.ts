import { defineDmsFrontendBuild } from "#dms/frontend-build";
import { backendBoundary } from "./build/backend-boundary.ts";
import { customerFileViewer } from "./build/customer-file-viewer.ts";
import { dmsDesign } from "./build/dms-design.ts";
import { viewerChunks } from "./build/viewer-chunks.ts";

export default defineDmsFrontendBuild((build) => {
  build.registerAutoImports([
    "layers/*/app/composables",
    "layers/*/app/utils",
    "layers/*/app/types",
  ]);
  build.registerVitePlugins(({ projectRoot }) => [
    backendBoundary(),
    dmsDesign(projectRoot),
    customerFileViewer(),
    viewerChunks(),
  ]);
});
