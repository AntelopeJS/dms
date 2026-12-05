import type { OpResult } from "@antelopejs/interface-dms-builder";
import { BUILDER_DISABLED_MESSAGE, isBuilderEnabled } from "../../../config";
import type { DesignExport } from "./design-outputs";

export type { DesignExport } from "./design-outputs";

/**
 * The project's design system as DTCG and `DESIGN.md`, `mockup`'s draft
 * when it holds one (see the engine's `exportDesign`). The engine loads on the first call, as the builder loads
 * it; the call is refused where the builder is not enabled.
 */
export async function exportDesign(
  mockup?: string,
): Promise<OpResult<DesignExport>> {
  if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
  const engine = await import("./design-outputs");
  const drafts = await import("./design-draft");
  return engine.exportDesign(drafts.designDirectoryFor(mockup));
}
