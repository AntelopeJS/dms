// @vitest-environment jsdom
import { describeCanvases } from "./helpers/canvas-input";
import { mountFlowCanvas } from "./helpers/canvas-input-engines";

describeCanvases([
  {
    name: "a Vue Flow canvas",
    mount: () => mountFlowCanvas(),
  },
  {
    name: "a Vue Flow canvas on macOS",
    mount: () => mountFlowCanvas({ isMac: true }),
  },
]);
