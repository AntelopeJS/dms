import {
  type ComponentUi,
  DesignError,
  dmsDefaultDesign,
  exportDtcg,
  type PublicVariable,
  readDesign,
  renderDesignMarkdown,
} from "@antelopejs/dms-design";
import type {
  CompiledDesignValues,
  DesignDocument,
  DesignUpdate,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import {
  compiledValues,
  compileOver,
  designIssues,
  fileProblem,
  invalidConfig,
  isCompiled,
  openForUpdate,
  parseTexts,
} from "./design";
import { stageBrand, updatesLogos } from "./design-brand";
import { updatedDocument } from "./design-document";
import { withCategoryFallbacks } from "./design-font-stacks";
import {
  designDirectory,
  documentTexts,
  readDesignFile,
  readDesignFiles,
} from "./design-layout";

/** What a design would compile to, nothing written: the palette of each role, the color modes it supports, the light and dark values at each contrast, the public variables, the rules of the atom settings for the mockup editor's design surfaces, and the `ui` app config of the atoms' default variants. */
export type DesignPreview = Pick<
  CompiledDesignValues,
  "colors" | "colorModes" | "values" | "increasedContrast"
> & {
  publicVariables: readonly PublicVariable[];
  componentsCss: string;
  ui: ComponentUi;
};

export type DesignPreviewed = DesignPreview & { document: DesignDocument };

/** What the design files `texts` compile to over the DMS default, nothing written. */
export function previewTexts(
  texts: ReadonlyMap<string, string | null>,
): OpResult<DesignPreview> {
  const compiled = compileOver(dmsDefaultDesign(), () => parseTexts(texts));
  if (!isCompiled(compiled)) return invalidConfig(designIssues(compiled));
  const { colors, colorModes, values, increasedContrast } =
    compiledValues(compiled);
  return {
    ok: true,
    data: {
      colors,
      colorModes,
      values,
      increasedContrast,
      publicVariables: compiled.publicVariables,
      componentsCss: compiled.componentsCss,
      ui: compiled.ui,
    },
    changes: [],
  };
}

/** What `document` compiles to over the DMS default, nothing written. */
export function previewDocument(
  document: DesignDocument,
): OpResult<DesignPreview> {
  return previewTexts(documentTexts(document));
}

/**
 * Compiles the project's design with `update` applied, the way
 * `updateDesign` would before it writes, and writes nothing: the
 * editor draws a change with it while it is still being made. Logos are
 * not previewed: an update with `uploads` is refused. The answer carries the
 * `document` the update would write, the one a write of the same update
 * stores. A preview reads nothing from the network, so a font the write
 * would fetch from Google Fonts has no fallbacks in it yet.
 */
export function previewDesign(
  update: DesignUpdate,
  directory: string = designDirectory(),
): OpResult<DesignPreviewed> {
  if (update.uploads !== undefined) {
    return invalidConfig([
      { pointer: "/uploads", message: "a preview takes no logo files" },
    ]);
  }
  const open = openForUpdate(directory, update, undefined);
  if ("ok" in open) return open;
  const document = updatedDocument(
    open.document,
    withCategoryFallbacks(
      update,
      updatedDocument(open.document, update).tokens,
      new Map(),
    ),
  );
  if (updatesLogos(update)) {
    const brand = stageBrand(
      open.files.directory,
      open.document.theme,
      document.theme,
      update,
      new Set(),
    );
    if (brand.kind === "refused") return invalidConfig(brand.issues);
    document.theme = brand.theme;
  }
  const preview = previewDocument(document);
  return preview.ok
    ? { ...preview, data: { ...preview.data, document } }
    : preview;
}

/** The project's design system as files to take elsewhere: the DTCG resolver document, absent while `design/` has no `theme.json`, and the `DESIGN.md` an agent reads. */
export interface DesignExport {
  dtcg?: string;
  markdown: string;
}

/**
 * The design system the dashboard draws, exported: `design/` as one DTCG
 * resolver document ({@link exportDtcg}) holding every file its resolver
 * references, and the `DESIGN.md` of the DMS default with `design/` over it
 * ({@link renderDesignMarkdown}). Refused, like design_get, while `design/`
 * does not compile or a file it references cannot be read inside it.
 */
export function exportDesign(
  directory: string = designDirectory(),
): OpResult<DesignExport> {
  const files = readDesignFiles(directory);
  if (files.refused) return fileProblem(files.refused, files.directory);
  const compiled = compileOver(dmsDefaultDesign(), () =>
    readDesign(files.directory),
  );
  if (!isCompiled(compiled)) {
    return invalidConfig(designIssues(compiled, files.directory));
  }
  let dtcg: string | undefined;
  try {
    dtcg = exportDtcg((file) => readDesignFile(files, file));
  } catch (error) {
    if (error instanceof DesignError) {
      return invalidConfig(designIssues(error.issues, files.directory));
    }
    throw error;
  }
  const markdown = renderDesignMarkdown(compiled);
  return {
    ok: true,
    data: dtcg === undefined ? { markdown } : { dtcg, markdown },
    changes: [],
  };
}
