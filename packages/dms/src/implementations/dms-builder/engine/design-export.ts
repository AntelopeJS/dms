import type { OpResult } from "@antelopejs/interface-dms-builder";
import { BUILDER_DISABLED_MESSAGE, isBuilderEnabled } from "../../../config";
import type { DesignExport } from "./design-outputs";
import { mockupNotFound, resolveDesignSystem } from "./design-systems";

export type { DesignExport } from "./design-outputs";

/**
 * The design system `mockup` uses, or the platform's without a mockup, as DTCG
 * and `DESIGN.md` (see the engine's `exportDesign`); `not_found` when no
 * mockup has the name. The engine loads on the first call, as the builder
 * loads it; the call is refused where the builder is not enabled.
 */
export async function exportDesign(
  mockup?: string,
): Promise<OpResult<DesignExport>> {
  if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
  const system = resolveDesignSystem(mockup);
  if (system === undefined) return mockupNotFound(mockup);
  const engine = await import("./design-outputs");
  return engine.exportDesign(system.directory);
}
