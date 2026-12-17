import {
  type DesignPreset,
  designPresetDirectory,
} from "@antelopejs/dms-design";
import type {
  DesignDocument,
  DesignJsonObject,
} from "@antelopejs/interface-dms-builder";
import { PRESET_LOOKS } from "./design-choices";
import { readDesignFiles, readDocument } from "./design-layout";
import { DMS_DEFAULT_PRESET } from "./design-update";

function isPresetName(preset: string): preset is DesignPreset {
  return Object.hasOwn(PRESET_LOOKS, preset);
}

function presetDocument(preset: DesignPreset): DesignDocument {
  const read = readDocument(readDesignFiles(designPresetDirectory(preset)));
  if (read.kind !== "document") {
    throw new Error(
      `The design preset ${preset} is not laid out the way the builder writes it: ${read.kind === "layout" ? read.reason : `${read.problem.file} ${read.problem.message}`}`,
    );
  }
  return read.document;
}

function brandOf(document: DesignDocument): DesignJsonObject {
  return document.theme.brand === undefined
    ? {}
    : { brand: document.theme.brand };
}

/**
 * `document` started from `preset`: the DMS default (`dms-default`) or a
 * preset of `@antelopejs/dms-design`. Its theme and tokens become the
 * preset's, with the brand of `document` kept, and its vision stays.
 */
export function startedDocument(
  document: DesignDocument,
  preset: string | undefined,
): DesignDocument {
  if (preset === undefined) return document;
  const started: DesignDocument =
    preset === DMS_DEFAULT_PRESET
      ? { theme: {}, tokens: { base: {}, light: {}, dark: {} } }
      : presetOf(preset);
  const result: DesignDocument = {
    theme: { ...brandOf(document), ...started.theme },
    tokens: started.tokens,
  };
  if (document.vision !== undefined) result.vision = document.vision;
  return result;
}

function presetOf(preset: string): DesignDocument {
  if (!isPresetName(preset))
    throw new Error(`${preset} is not a design preset`);
  const { theme, tokens } = presetDocument(preset);
  const { brand: _brand, ...differences } = theme;
  return { theme: differences, tokens };
}
