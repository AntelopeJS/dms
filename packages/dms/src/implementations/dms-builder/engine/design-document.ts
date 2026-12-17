import type {
  DesignDocument,
  DesignUpdate,
} from "@antelopejs/interface-dms-builder";
import { TOKEN_FILES } from "./design-layout";
import { applyMergePatch, mergeTokens } from "./design-patch";
import { startedDocument } from "./design-presets";

export function patchedDocument(
  document: DesignDocument,
  update: DesignUpdate,
): DesignDocument {
  const tokens = { ...document.tokens };
  for (const file of TOKEN_FILES) {
    const patch = update.tokens?.[file];
    if (patch !== undefined) tokens[file] = mergeTokens(tokens[file], patch);
  }
  const updated: DesignDocument = {
    theme:
      update.theme === undefined
        ? document.theme
        : applyMergePatch(document.theme, update.theme),
    tokens,
  };
  const vision = update.vision === undefined ? document.vision : update.vision;
  if (vision !== null && vision !== undefined) updated.vision = vision;
  return updated;
}

/**
 * The design `update` makes of `document`: the start its `preset` names, then
 * its own `theme`, `tokens` and `vision` over it. Every update and every
 * preview goes through here.
 */
export function updatedDocument(
  document: DesignDocument,
  update: DesignUpdate,
): DesignDocument {
  return patchedDocument(startedDocument(document, update.preset), update);
}
