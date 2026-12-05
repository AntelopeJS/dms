import { dmsDefaultDesign, type PublicVariable } from "@antelopejs/dms-design";
import type {
  CompiledDesignValues,
  DesignDocument,
  DesignUpdate,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import {
  compileOver,
  compiledValues,
  designIssues,
  invalidConfig,
  isCompiled,
  openForUpdate,
  parseTexts,
  updatedDocument,
} from "./design";
import { designDirectory, documentTexts } from "./design-layout";

/** What a design would compile to, nothing written: the palette of each role, the light and dark values, and the public variables. */
export interface DesignPreview {
  colors: CompiledDesignValues["colors"];
  values: CompiledDesignValues["values"];
  publicVariables: readonly PublicVariable[];
  /** The rules of the atom settings for the mockup editor's design surfaces. */
  componentsCss: string;
}

/** What `document` compiles to over the DMS default, nothing written. */
export function previewDocument(
  document: DesignDocument,
): OpResult<DesignPreview> {
  const compiled = compileOver(dmsDefaultDesign(), () =>
    parseTexts(documentTexts(document)),
  );
  if (!isCompiled(compiled)) return invalidConfig(designIssues(compiled));
  const { colors, values } = compiledValues(compiled);
  return {
    ok: true,
    data: {
      colors,
      values,
      publicVariables: compiled.publicVariables,
      componentsCss: compiled.componentsCss,
    },
    changes: [],
  };
}

/**
 * Compiles the project's design with `update` applied, the way
 * {@link updateDesign} would before it writes, and writes nothing: the
 * editor draws a change with it while it is still being made. Logos are
 * not previewed: an update with `uploads` is refused.
 */
export function previewDesign(
  update: DesignUpdate,
  directory: string = designDirectory(),
): OpResult<DesignPreview> {
  if (update.uploads !== undefined) {
    return invalidConfig([
      { pointer: "/uploads", message: "a preview takes no logo files" },
    ]);
  }
  const open = openForUpdate(directory, update, undefined);
  if ("ok" in open) return open;
  return previewDocument(updatedDocument(open.document, update));
}
