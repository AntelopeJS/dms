import type {
  DesignDocument,
  DesignUpdate,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { BUILDER_DISABLED_MESSAGE, isBuilderEnabled } from "../../../config";
import type { DesignPreview, DesignPreviewed } from "./design-outputs";
import { mockupNotFound, resolveDesignSystem } from "./design-systems";

export type { DesignPreview, DesignPreviewed } from "./design-outputs";

/**
 * What `update` would compile to over the design system `mockup` uses, or the
 * platform's without a mockup, nothing written (see the engine's
 * `previewDesign`); `not_found` when no mockup has the name. The engine loads
 * on the first call, as the builder loads it, so a production start never
 * does; the call is refused, like every builder operation, where the builder
 * is not enabled.
 */
export async function previewDesign(
  update: DesignUpdate,
  mockup?: string,
): Promise<OpResult<DesignPreviewed>> {
  if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
  const system = resolveDesignSystem(mockup);
  if (system === undefined) return mockupNotFound(mockup);
  const engine = await import("./design-outputs");
  return engine.previewDesign(update, system.directory);
}

/** What `document` compiles to, nothing written (see the engine's `previewDocument`), loaded and refused as {@link previewDesign} is. */
export async function previewDocument(
  document: DesignDocument,
): Promise<OpResult<DesignPreview>> {
  if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
  const engine = await import("./design-outputs");
  return engine.previewDocument(document);
}
