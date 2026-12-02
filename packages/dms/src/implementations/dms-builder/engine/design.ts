import path from "node:path";
import {
  type CompiledDesign,
  compileDesign,
  DesignError,
  type DesignIssue,
  type DesignSource,
  type DmsDefaultDesign,
  dmsDefaultDesign,
  exportDtcg,
  type HostedFont,
  parseDesign,
  type PublicVariable,
  readDesign,
  renderDesignMarkdown,
  THEME_FILE,
} from "@antelopejs/dms-design";
import { Logging } from "@antelopejs/interface-core/logging";
import type {
  CompiledDesignValues,
  FileChange,
  DesignDocument,
  DesignStructure,
  DesignUpdate,
  DesignUpdated,
  MutationOpts,
  OpResult,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import {
  type DownloadedFontFile,
  downloadMissingFontFiles,
  FONT_DIRECTORY,
  hostedFontsOf,
  orphanedFontFiles,
} from "./design-fonts";
import {
  BUILDER_THEME_FIELDS,
  type DesignFiles,
  DESIGN_DIRECTORY,
  designVersion,
  documentTexts,
  type FileProblem,
  readDesignFile,
  readDesignFiles,
  readDocument,
  TOKEN_DIRECTORY,
  TOKEN_FILES,
} from "./design-layout";
import { BRAND_DIRECTORY, type StagedDesignLogos } from "./design-logos";
import { stageBrand, updatesLogos } from "./design-brand";
import { applyMergePatch, mergeTokens } from "./design-patch";
import { COLOR_MODES, designUpdateIssues } from "./design-update";
import { FileBatch, removeIfEmpty } from "./file-batch";
import { unsupported } from "./ops";
import { isString } from "./scalar-guards";

function issuePointer(
  file: string | undefined,
  at: string | undefined,
): string {
  const location = `${DESIGN_DIRECTORY}/${file ?? THEME_FILE}`;
  return at === undefined
    ? location
    : `${location}#/${at.split(".").map(escapePointerToken).join("/")}`;
}

function escapePointerToken(token: string): string {
  return token.replaceAll("~", "~0").replaceAll("/", "~1");
}

function invalidConfig(issues: ValidationIssue[]): OpResult<never> {
  return { ok: false, error: { code: "invalid_config", issues } };
}

function designIssues(issues: readonly DesignIssue[]): ValidationIssue[] {
  return issues.map(({ file, path: at, message }) => ({
    pointer: issuePointer(file, at),
    message,
  }));
}

function fileProblem({ file, message }: FileProblem): OpResult<never> {
  return invalidConfig([{ pointer: issuePointer(file, undefined), message }]);
}

function compileOver(
  dms: DmsDefaultDesign,
  project: () => DesignSource | undefined,
): CompiledDesign | readonly DesignIssue[] {
  try {
    const source = project();
    return compileDesign(
      source === undefined ? dms.sources : [...dms.sources, source],
      dms,
    );
  } catch (error) {
    if (error instanceof DesignError) return error.issues;
    throw error;
  }
}

function isCompiled(
  compiled: CompiledDesign | readonly DesignIssue[],
): compiled is CompiledDesign {
  return !Array.isArray(compiled);
}

function compiledValues(compiled: CompiledDesign): CompiledDesignValues {
  return {
    colors: { ...compiled.uiColors },
    inputRoles: { ...compiled.inputRoles },
    values: {
      light: { ...compiled.resolved.light },
      dark: { ...compiled.resolved.dark },
    },
    increasedContrast: {
      light: { ...compiled.increasedContrast.light },
      dark: { ...compiled.increasedContrast.dark },
    },
  };
}

export async function getDesign(): Promise<OpResult<DesignStructure>> {
  const files = readDesignFiles();
  const compiled = compileOver(dmsDefaultDesign(), () =>
    readDesign(files.directory),
  );
  if (!isCompiled(compiled)) return invalidConfig(designIssues(compiled));
  const read = readDocument(files);
  if (read.kind === "problem") return fileProblem(read.problem);
  const structure = {
    directory: files.directory,
    exists: files.texts.has(THEME_FILE),
    compiled: compiledValues(compiled),
    version: files.version,
  };
  return {
    ok: true,
    data:
      read.kind === "document"
        ? { ...structure, editable: true, document: read.document }
        : { ...structure, editable: false, reason: read.reason },
    changes: [],
  };
}

function staleError(files: DesignFiles): OpResult<never> {
  return {
    ok: false,
    error: {
      code: "stale",
      ref: path.join(files.directory, THEME_FILE),
      currentVersion: files.version,
    },
  };
}

function updateIssues(update: DesignUpdate): ValidationIssue[] {
  const contractIssues = designUpdateIssues(update);
  if (contractIssues.length > 0) return contractIssues;
  const theme = update.theme ?? {};
  return BUILDER_THEME_FIELDS.filter((field) =>
    Object.hasOwn(theme, field),
  ).map((field) => ({
    pointer: `/theme/${field}`,
    message: `${THEME_FILE} ${field} is the builder's to write: send the ${field === "vision" ? "text as `vision`" : "tokens as `tokens`"}`,
  }));
}

function updatedDocument(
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

function parseTexts(
  texts: ReadonlyMap<string, string | null>,
): DesignSource | undefined {
  return parseDesign((file) => texts.get(file) ?? undefined);
}

function changedValues(
  before: CompiledDesign,
  after: CompiledDesign,
): DesignUpdated["changed"] {
  const changed: DesignUpdated["changed"] = { light: {}, dark: {} };
  for (const mode of COLOR_MODES) {
    const old = new Map(Object.entries(before.resolved[mode]));
    for (const [variable, value] of Object.entries(after.resolved[mode])) {
      if (old.get(variable) !== value) changed[mode][variable] = value;
      old.delete(variable);
    }
    for (const variable of old.keys()) changed[mode][variable] = null;
  }
  return changed;
}

function stageDocument(
  files: DesignFiles,
  texts: ReadonlyMap<string, string | null>,
  batch: FileBatch,
): void {
  for (const [file, text] of texts) {
    const filePath = path.join(files.directory, file);
    if (text === null) batch.stageRemoval(filePath);
    else batch.stageWrite(filePath, text);
  }
}

interface OpenDesign {
  files: DesignFiles;
  document: DesignDocument;
}

function openForUpdate(
  update: DesignUpdate,
  opts: MutationOpts | undefined,
): OpenDesign | OpResult<never> {
  const issues = updateIssues(update);
  if (issues.length > 0) return invalidConfig(issues);
  const files = readDesignFiles();
  const expected = opts?.expectedVersion;
  if (expected !== undefined && expected !== files.version) {
    return staleError(files);
  }
  const read = readDocument(files);
  if (read.kind === "problem") return fileProblem(read.problem);
  if (read.kind === "layout") {
    return unsupported(
      `${files.directory} is not laid out the way the builder writes it: ${read.reason}. Edit its files directly.`,
    );
  }
  return { files, document: read.document };
}

interface PlannedUpdate {
  texts: ReadonlyMap<string, string | null>;
  logos: StagedDesignLogos | undefined;
  source: DesignSource | undefined;
  before: CompiledDesign | readonly DesignIssue[];
  after: CompiledDesign;
}

function planUpdate(
  { files, document }: OpenDesign,
  update: DesignUpdate,
): PlannedUpdate | OpResult<never> {
  const updated = updatedDocument(document, update);
  const brand = updatesLogos(update)
    ? stageBrand(files.directory, document.theme, updated.theme, update)
    : undefined;
  if (brand?.kind === "refused") return invalidConfig(brand.issues);
  if (brand !== undefined) updated.theme = brand.theme;
  const texts = documentTexts(updated);
  const dms = dmsDefaultDesign();
  let source: DesignSource | undefined;
  const after = compileOver(dms, () => {
    source = parseTexts(texts);
    return source;
  });
  if (!isCompiled(after)) return invalidConfig(designIssues(after));
  return {
    texts,
    logos: brand?.logos,
    source,
    before: compileOver(dms, () => parseTexts(files.texts)),
    after,
  };
}

function writeUpdate(
  files: DesignFiles,
  plan: PlannedUpdate,
  fonts: HostedFont[],
  fontFiles: readonly DownloadedFontFile[],
): FileChange[] {
  const batch = new FileBatch();
  stageDocument(files, plan.texts, batch);
  for (const write of [...(plan.logos?.writes ?? []), ...fontFiles]) {
    batch.stageWrite(write.filePath, write.bytes);
  }
  for (const orphan of [
    ...(plan.logos?.removals ?? []),
    ...orphanedFontFiles(fonts, files.directory),
  ]) {
    batch.stageRemoval(orphan);
  }
  const changes = batch.flush();
  for (const folder of [TOKEN_DIRECTORY, FONT_DIRECTORY, BRAND_DIRECTORY]) {
    removeIfEmpty(path.join(files.directory, folder));
  }
  return changes;
}

function updatedResult(
  plan: PlannedUpdate,
  changes: FileChange[],
): OpResult<DesignUpdated> {
  const { texts, before, after } = plan;
  const written = new Map<string, string>();
  for (const [file, text] of texts) if (text !== null) written.set(file, text);
  const result: OpResult<DesignUpdated> = {
    ok: true,
    data: {
      version: designVersion(written),
      colors: { ...after.uiColors },
      changed: isCompiled(before)
        ? changedValues(before, after)
        : {
            light: { ...after.resolved.light },
            dark: { ...after.resolved.dark },
          },
    },
    changes,
  };
  const warnings = plan.logos?.warnings ?? [];
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}

/** What a design update would compile to, nothing written: the light and dark values at each contrast, and the public variables. */
export type DesignPreview = Pick<
  CompiledDesignValues,
  "values" | "increasedContrast"
> & { publicVariables: readonly PublicVariable[] };

/**
 * Compiles the project's design with `update` applied, the way
 * {@link updateDesign} would before it writes, and writes nothing: the
 * editor draws a change with it while it is still being made. Logos are
 * not previewed: an update with `uploads` is refused.
 */
export function previewDesign(update: DesignUpdate): OpResult<DesignPreview> {
  if (update.uploads !== undefined) {
    return invalidConfig([
      { pointer: "/uploads", message: "a preview takes no logo files" },
    ]);
  }
  const open = openForUpdate(update, undefined);
  if ("ok" in open) return open;
  const texts = documentTexts(updatedDocument(open.document, update));
  const compiled = compileOver(dmsDefaultDesign(), () => parseTexts(texts));
  if (!isCompiled(compiled)) return invalidConfig(designIssues(compiled));
  const { values, increasedContrast } = compiledValues(compiled);
  return {
    ok: true,
    data: {
      values,
      increasedContrast,
      publicVariables: compiled.publicVariables,
    },
    changes: [],
  };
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
export function exportDesign(): OpResult<DesignExport> {
  const files = readDesignFiles();
  if (files.refused) return fileProblem(files.refused);
  const compiled = compileOver(dmsDefaultDesign(), () =>
    readDesign(files.directory),
  );
  if (!isCompiled(compiled)) return invalidConfig(designIssues(compiled));
  let dtcg: string | undefined;
  try {
    dtcg = exportDtcg((file) => readDesignFile(files, file));
  } catch (error) {
    if (error instanceof DesignError) {
      return invalidConfig(designIssues(error.issues));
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

export async function updateDesign(
  update: DesignUpdate,
  opts?: MutationOpts,
): Promise<OpResult<DesignUpdated>> {
  const open = openForUpdate(update, opts);
  if ("ok" in open) return open;
  const plan = planUpdate(open, update);
  if ("ok" in plan) return plan;
  const fonts = hostedFontsOf(plan.source);
  const fontFiles = await downloadMissingFontFiles(fonts, open.files.directory);
  if (isString(fontFiles)) return unsupported(fontFiles);
  const settled = readDesignFiles();
  if (settled.version !== open.files.version) return staleError(settled);
  const changes = writeUpdate(open.files, plan, fonts, fontFiles);
  Logging.Info(
    `[DMS] design/ updated (${changes.length} files): ${update.action}`,
  );
  return updatedResult(plan, changes);
}
