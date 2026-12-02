import fs from "node:fs";
import path from "node:path";
import {
  type CompiledDesign,
  compileDesign,
  DesignError,
  type DesignIssue,
  type DesignSource,
  dmsDefaultDesign,
  parseDesign,
  readDesign,
  THEME_FILE,
} from "@antelopejs/dms-design";
import { Logging } from "@antelopejs/interface-core/logging";
import type {
  CompiledDesignValues,
  DesignDocument,
  DesignStructure,
  DesignUpdate,
  DesignUpdated,
  MutationOpts,
  OpResult,
  ValidationIssue,
} from "@antelopejs/interface-dms-builder";
import {
  downloadMissingFontFiles,
  hostedFontsOf,
  orphanedFontFiles,
} from "./design-fonts";
import {
  BUILDER_THEME_FIELDS,
  type DesignFiles,
  DESIGN_DIRECTORY,
  documentTexts,
  type FileProblem,
  readDesignFiles,
  readDocument,
  TOKEN_FILES,
} from "./design-layout";
import {
  planThemeMigration,
  type ThemeMigrationPlan,
} from "./design-migration";
import { mergeObject, mergeTokens } from "./design-patch";
import { COLOR_MODES, designUpdateIssues } from "./design-update";
import { FileBatch } from "./file-batch";
import { unsupported } from "./ops";
import { isString } from "./scalar-guards";

function issuePointer(file: string | undefined, at: string | undefined) {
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

/**
 * Compiles the project's design over the DMS default. Returns the design
 * problems, each with its file, when it does not compile.
 */
function compileOver(
  project: () => DesignSource | undefined,
): CompiledDesign | readonly DesignIssue[] {
  const dms = dmsDefaultDesign();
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
  };
}

export async function getDesign(): Promise<OpResult<DesignStructure>> {
  const files = readDesignFiles();
  let source: DesignSource | undefined;
  const compiled = compileOver(() => {
    source = readDesign(files.directory);
    return source;
  });
  if (!isCompiled(compiled)) return invalidConfig(designIssues(compiled));
  const read = readDocument(files);
  if (read.kind === "problem") return fileProblem(read.problem);
  const structure: Omit<DesignStructure, "editable" | "document" | "reason"> = {
    directory: files.directory,
    exists: files.texts.has(THEME_FILE),
    compiled: compiledValues(compiled),
    version: files.version,
  };
  const migration = await planThemeMigration(files.directory, source);
  if (migration !== undefined && migration.report.moved.length > 0) {
    structure.themeLayer = migration.report;
  }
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

/** Why the update cannot apply: a shape it does not have, or a `theme.json` field the builder writes. */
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

/** `document` with the update applied, in memory. */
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
        : mergeObject(document.theme, update.theme),
    tokens,
  };
  const vision = update.vision === undefined ? document.vision : update.vision;
  if (vision !== null && vision !== undefined) updated.vision = vision;
  return updated;
}

/**
 * The plan of the theme layer's move when the update asks for it: undefined
 * otherwise, and a `stale` error when a file of the layer the plan rewrites
 * changed since it was read.
 */
async function themeMigration(
  update: DesignUpdate,
  files: DesignFiles,
): Promise<ThemeMigrationPlan | undefined> {
  return update.migrateThemeLayer === true
    ? planThemeMigration(files.directory, parseTexts(files.texts))
    : undefined;
}

function changedLayerFile(
  plan: ThemeMigrationPlan | undefined,
): string | undefined {
  return plan?.edits.find(
    (edit) => readLayerText(edit.filePath) !== edit.before,
  )?.filePath;
}

function readLayerText(filePath: string): string | undefined {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return undefined;
  }
}

/** The layer's edits and the copied files of the plan, staged in `batch`. */
function stageMigration(plan: ThemeMigrationPlan, batch: FileBatch): void {
  for (const edit of plan.edits) {
    if (edit.after === null) batch.stageRemoval(edit.filePath);
    else batch.stageWrite(edit.filePath, edit.after);
  }
  for (const copy of plan.copies) {
    batch.stageWrite(copy.to, fs.readFileSync(copy.from));
  }
}

/** The design the texts make, read as `readDesign` reads a directory. */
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

/**
 * Applies `update` to the project's design and writes it: its files, the
 * fonts its tokens host, and the removal of the font files no token uses.
 * Everything is checked and compiled, and every missing font file
 * downloaded, before any file is written.
 */
export async function updateDesign(
  update: DesignUpdate,
  opts?: MutationOpts,
): Promise<OpResult<DesignUpdated>> {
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
  const before = compileOver(() => parseTexts(files.texts));
  const migration = await themeMigration(update, files);
  const document =
    migration === undefined
      ? read.document
      : updatedDocument(read.document, {
          action: update.action,
          theme: migration.theme,
          tokens: migration.tokens,
        });
  const texts = documentTexts(updatedDocument(document, update));
  let source: DesignSource | undefined;
  const after = compileOver(() => {
    source = parseTexts(texts);
    return source;
  });
  if (!isCompiled(after)) return invalidConfig(designIssues(after));
  const fonts = hostedFontsOf(source);
  const fontFiles = await downloadMissingFontFiles(
    fonts,
    files.directory,
    new Set(migration?.copies.map((copy) => copy.to)),
  );
  if (isString(fontFiles)) return unsupported(fontFiles);
  const settled = readDesignFiles();
  if (settled.version !== files.version) {
    return staleError(settled);
  }
  const changedLayer = changedLayerFile(migration);
  if (changedLayer !== undefined) {
    return {
      ok: false,
      error: {
        code: "stale",
        ref: changedLayer,
        currentVersion: settled.version,
      },
    };
  }
  const batch = new FileBatch();
  stageDocument(files, texts, batch);
  if (migration !== undefined) stageMigration(migration, batch);
  for (const file of fontFiles) batch.stageWrite(file.filePath, file.bytes);
  for (const orphan of orphanedFontFiles(fonts, files.directory)) {
    batch.stageRemoval(orphan);
  }
  const changes = batch.flush();
  Logging.Info(
    `[DMS] design/ updated (${changes.length} files): ${update.action}`,
  );
  const data: DesignUpdated = {
    version: readDesignFiles().version,
    colors: { ...after.uiColors },
    changed: isCompiled(before)
      ? changedValues(before, after)
      : {
          light: { ...after.resolved.light },
          dark: { ...after.resolved.dark },
        },
  };
  if (migration !== undefined) data.themeLayer = migration.report;
  return { ok: true, data, changes };
}
