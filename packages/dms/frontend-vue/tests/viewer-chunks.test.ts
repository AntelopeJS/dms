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
const LAZY = new Set([VIEWER, VIEWER_LAYOUT, FRAME, WORKBENCH, LOGIN]);

/** A module graph from each module's static imports, where the registry loads every component of `LAZY`. */
function graph(table: Record<string, string[]>) {
  const imports = new Map(Object.entries(table));
  return {
    ids: [...new Set([...Object.keys(table), ...Object.values(table).flat()])],
    modules: {
      getModuleInfo: (id: string) => ({
        importedIds: imports.get(id) ?? [],
        dynamicImporters: LAZY.has(id) ? [REGISTRY] : [],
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
