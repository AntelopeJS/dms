import type {
  DesignDocument,
  DesignUpdate,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { BUILDER_DISABLED_MESSAGE, isBuilderEnabled } from "../../../config";
import type { DesignPreview } from "./design-outputs";

export type { DesignPreview } from "./design-outputs";

/**
 * What `update` would compile to over the design of `mockup`'s draft, or
 * `design/` without one, nothing written (see the engine's `previewDesign`). The engine loads on the first call, as the builder loads
 * it, so a production start never does; the call is refused, like every
 * builder operation, where the builder is not enabled.
 */
export async function previewDesign(
  update: DesignUpdate,
  mockup?: string,
): Promise<OpResult<DesignPreview>> {
  if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
  const engine = await import("./design-outputs");
  const drafts = await import("./design-draft");
  return engine.previewDesign(update, drafts.designDirectoryFor(mockup));
}

/** What `document` compiles to, nothing written (see the engine's `previewDocument`), loaded and refused as {@link previewDesign} is. */
export async function previewDocument(
  document: DesignDocument,
): Promise<OpResult<DesignPreview>> {
  if (!isBuilderEnabled(true)) throw new Error(BUILDER_DISABLED_MESSAGE);
  const engine = await import("./design-outputs");
  return engine.previewDocument(document);
}
