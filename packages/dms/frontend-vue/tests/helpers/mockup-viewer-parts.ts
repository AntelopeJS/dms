import { nextTick } from "vue";
import { vi } from "vitest";

/**
 * Imports the parts the viewer loads on demand (the modes, the database
 * explorer, the design start flow, the inspector's slider and switch), so a
 * test that opens one sees it drawn once the viewer settles.
 */
export async function loadViewerParts(): Promise<void> {
  await Promise.all([
    import("../../layers/dms-ui/app/entries/components/block-preview/design-system/components/ComponentsMode"),
    import("../../layers/dms-ui/app/entries/components/block-preview/design-system/MockupDesignMode"),
    import("../../layers/dms-ui/app/entries/components/block-preview/MockupDatabase"),
    import("../../layers/dms-ui/app/entries/components/block-preview/design-system/start/DesignStartModal"),
    import("../../layers/dms-ui/app/entries/components/block-preview/MockupInspectorRangeOrSwitch"),
  ]);
}

/** Lets the viewer settle once a part it loads on demand (a mode, the database explorer) loaded and drew. */
export async function flushLoaded(): Promise<void> {
  await vi.dynamicImportSettled();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}
