import { expect, it } from "vitest";
import {
  type ModuleGraph,
  surfaceChunks,
  withSurfaceModules,
} from "../build/viewer-chunks.ts";

const ROOT = "/app";
const VIEWER = `${ROOT}/layers/dms-ui/app/components/block-preview/MockupViewer.vue`;
const VIEWER_LAYOUT = `${ROOT}/layers/dms-layout/app/custom-layouts/MockupLayout.vue`;
const FRAME = `${ROOT}/layers/dms-ui/app/components/block-preview/BlockPreview.vue`;
const WORKBENCH = `${ROOT}/layers/dms-ui/app/build/components/block-preview/MockupWorkbench.vue`;
const SKETCH = `${ROOT}/layers/dms-ui/app/build/utils/sketch.ts`;
const PREVIEW_MESSAGES = `${ROOT}/layers/dms-ui/app/build/utils/blockPreviewMessages.ts`;
const TOOLTIP = `${ROOT}/node_modules/@nuxt/ui/Tooltip.vue`;
const LOGIN = `${ROOT}/layers/dms-auth/app/custom-pages/auth/login.vue`;
const REGISTRY = `${ROOT}/dms.frontend.ts`;
const MODE_VIEWS = `${ROOT}/layers/dms-ui/app/build/components/block-preview/mockupModeViews.ts`;
const DESIGN_MODE = `${ROOT}/layers/dms-ui/app/build/components/block-preview/design-system/MockupDesignMode.vue`;
const DESIGN_ONLY = `${ROOT}/layers/dms-ui/app/build/utils/designTuner.ts`;
const DESIGN_BOARD = `${ROOT}/layers/dms-ui/app/build/components/block-preview/design-system/DesignSpecimenBoard.vue`;
const DATABASE = `${ROOT}/layers/dms-ui/app/build/components/block-preview/MockupDatabase.vue`;
const FLOWS_MODE = `${ROOT}/layers/dms-ui/app/build/components/block-preview/flows/MockupFlowsMode.vue`;
const FLOW_CANVAS = `${ROOT}/layers/dms-ui/app/build/components/block-preview/flows/MockupFlowCanvas.vue`;
const PIN_LAYER = `${ROOT}/layers/dms-ui/app/build/components/block-preview/MockupPinLayer.vue`;
const LAZY = new Set([
  VIEWER,
  VIEWER_LAYOUT,
  FRAME,
  WORKBENCH,
  LOGIN,
  DESIGN_BOARD,
  PIN_LAYER,
]);

/**
 * A module graph from each module's static imports, where the registry loads every component of `LAZY`, and each
 * module of `loaders` is loaded by the modules it lists.
 */
function graph(
  table: Record<string, string[]>,
  loaders: Record<string, string[]> = {},
) {
  const imports = new Map(Object.entries(table));
  const importers = new Map(Object.entries(loaders));
  return {
    ids: [
      ...new Set([
        ...Object.keys(table),
        ...Object.values(table).flat(),
        ...Object.keys(loaders),
      ]),
    ],
    modules: {
      getModuleInfo: (id: string) => ({
        importedIds: imports.get(id) ?? [],
        dynamicImporters: importers.get(id) ?? (LAZY.has(id) ? [REGISTRY] : []),
      }),
    } satisfies ModuleGraph,
  };
}

it("puts what only the viewer imports in its chunk, a registry component included, and leaves what login also imports to Rolldown", () => {
  const { ids, modules } = graph({
    [VIEWER]: [WORKBENCH, TOOLTIP],
    [VIEWER_LAYOUT]: [SKETCH],
    [WORKBENCH]: [],
    [LOGIN]: [TOOLTIP],
  });

  expect(Object.fromEntries(surfaceChunks(ids, modules))).toEqual({
    [VIEWER]: "mockup-viewer",
    [VIEWER_LAYOUT]: "mockup-viewer",
    [WORKBENCH]: "mockup-viewer",
    [SKETCH]: "mockup-viewer",
  });
});

it("keeps the preview frame's code out of the viewer's chunk, since the public docs embed loads the frame alone", () => {
  const { ids, modules } = graph({
    [VIEWER]: [SKETCH, PREVIEW_MESSAGES],
    [FRAME]: [PREVIEW_MESSAGES],
  });

  const chunks = surfaceChunks(ids, modules);

  expect(chunks.get(FRAME)).toBe("block-preview");
  expect(chunks.get(SKETCH)).toBe("mockup-viewer");
  expect(chunks.has(PREVIEW_MESSAGES)).toBe(false);
});

it("keeps in the viewer's chunk what it shares with a mode it loads on demand, a registry component of the mode included, and puts the mode's own code in the mode's chunk (fails when a lazy mode splits the viewer's chunk, or loads with it)", () => {
  const { ids, modules } = graph(
    {
      [VIEWER]: [MODE_VIEWS, SKETCH, PREVIEW_MESSAGES, PIN_LAYER],
      [MODE_VIEWS]: [],
      [DESIGN_MODE]: [SKETCH, DESIGN_ONLY, DESIGN_BOARD],
      [DESIGN_BOARD]: [PREVIEW_MESSAGES],
      [DESIGN_ONLY]: [],
      [FLOWS_MODE]: [FLOW_CANVAS],
      [FLOW_CANVAS]: [PIN_LAYER],
    },
    {
      [DESIGN_MODE]: [MODE_VIEWS, REGISTRY],
      [FLOWS_MODE]: [MODE_VIEWS, REGISTRY],
    },
  );

  expect(Object.fromEntries(surfaceChunks(ids, modules))).toEqual({
    [VIEWER]: "mockup-viewer",
    [MODE_VIEWS]: "mockup-viewer",
    [SKETCH]: "mockup-viewer",
    [PREVIEW_MESSAGES]: "mockup-viewer",
    [PIN_LAYER]: "mockup-viewer",
    [DESIGN_MODE]: "mockup-viewer-design",
    [DESIGN_BOARD]: "mockup-viewer-design",
    [DESIGN_ONLY]: "mockup-viewer-design",
    [FLOWS_MODE]: "mockup-viewer-flows",
    [FLOW_CANVAS]: "mockup-viewer-flows",
  });
});

it("leaves to Rolldown what two parts share and the viewer does not, since either part loads alone (fails when one part's chunk holds the other's code)", () => {
  const { ids, modules } = graph(
    {
      [VIEWER]: [MODE_VIEWS],
      [DESIGN_MODE]: [DESIGN_ONLY],
      [DATABASE]: [DESIGN_ONLY],
    },
    {
      [DESIGN_MODE]: [MODE_VIEWS, REGISTRY],
      [DATABASE]: [MODE_VIEWS, REGISTRY],
    },
  );

  const chunks = surfaceChunks(ids, modules);

  expect(chunks.get(DESIGN_MODE)).toBe("mockup-viewer-design");
  expect(chunks.get(DATABASE)).toBe("mockup-viewer-database");
  expect(chunks.has(DESIGN_ONLY)).toBe(false);
});

it("keys each source file of a surface's chunk to the chunk's entry, so the server links its stylesheet", () => {
  const chunk = {
    file: "assets/mockup-viewer-1.js",
    css: ["assets/mockup-viewer-1.css"],
  };
  const manifest = new Map<string, { file: string; css?: string[] }>([
    ["_mockup-viewer-1.js", chunk],
    [
      "layers/dms-ui/app/components/kpi/KpiCard.vue",
      { file: "assets/KpiCard-2.js" },
    ],
  ]);

  const next = withSurfaceModules(
    manifest,
    {
      fileName: chunk.file,
      moduleIds: [
        `${VIEWER}?vue&type=style&index=0&lang.css`,
        VIEWER,
        "\0virtual:helper",
      ],
    },
    ROOT,
  );

  expect(
    next.get("layers/dms-ui/app/components/block-preview/MockupViewer.vue"),
  ).toEqual({
    ...chunk,
    src: "layers/dms-ui/app/components/block-preview/MockupViewer.vue",
  });
  expect(next.get("layers/dms-ui/app/components/kpi/KpiCard.vue")).toEqual({
    file: "assets/KpiCard-2.js",
  });
  expect(next.size).toBe(3);
});
