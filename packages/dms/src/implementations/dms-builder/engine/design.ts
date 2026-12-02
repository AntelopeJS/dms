import path from "node:path";
import {
  type CompiledDesign,
  compileDesign,
  DesignError,
  type DesignIssue,
  type DesignSource,
  dmsDefaultDesign,
  type HostedFont,
  parseDesign,
  readDesign,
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
  documentTexts,
  type FileProblem,
  readDesignFiles,
  readDocument,
  TOKEN_DIRECTORY,
  TOKEN_FILES,
} from "./design-layout";
import { BRAND_DIRECTORY, type StagedDesignLogos } from "./design-logos";
import { stageBrand, updatesLogos } from "./design-brand";
import type { ThemeMigrationPlan } from "./design-migration";
import {
  layerStaleError,
  pendingThemeLayer,
  providedFonts,
  stageThemeMigration,
  themeMigration,
} from "./design-migration-apply";
import { mergeObject, mergeTokens } from "./design-patch";
import { COLOR_MODES, designUpdateIssues } from "./design-update";
import { FileBatch, removeIfEmpty } from "./file-batch";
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
  const themeLayer = await pendingThemeLayer(files.directory, source);
  if (themeLayer !== undefined) structure.themeLayer = themeLayer;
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

/** The design an update applies to, read and checked. */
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

/** What an update writes, compiled and checked, with nothing written yet. */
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
  let source: DesignSource | undefined;
  const after = compileOver(() => {
    source = parseTexts(texts);
    return source;
  });
  if (!isCompiled(after)) return invalidConfig(designIssues(after));
  return {
    texts,
    logos: brand?.logos,
    source,
    before: compileOver(() => parseTexts(files.texts)),
    after,
  };
}

/** Writes a planned update in one batch, and removes the folders it emptied. */
function writeUpdate(
  files: DesignFiles,
  plan: PlannedUpdate,
  fonts: HostedFont[],
  fontFiles: readonly DownloadedFontFile[],
  migration: ThemeMigrationPlan | undefined,
): FileChange[] {
  const batch = new FileBatch();
  if (migration !== undefined) stageThemeMigration(migration, batch);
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
  migration: ThemeMigrationPlan | undefined,
): OpResult<DesignUpdated> {
  const { before, after } = plan;
  const result: OpResult<DesignUpdated> = {
    ok: true,
    data: {
      version: readDesignFiles().version,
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
  if (migration !== undefined && result.ok) {
    result.data.themeLayer = migration.report;
  }
  const warnings = [
    ...(migration?.warnings ?? []),
    ...(plan.logos?.warnings ?? []),
  ];
  if (warnings.length > 0) result.warnings = warnings;
  return result;
}

/**
 * Applies `update` to the project's design and writes it: its files, the
 * logos it sends or names, the fonts its tokens host, and the removal of the
 * logo and font files the design no longer uses. Everything is checked and
 * compiled, and every missing font file downloaded, before any file is
 * written.
 */
export async function updateDesign(
  update: DesignUpdate,
  opts?: MutationOpts,
): Promise<OpResult<DesignUpdated>> {
  const open = openForUpdate(update, opts);
  if ("ok" in open) return open;
  const migration = await themeMigration(update, open.files);
  const plan = planUpdate(
    migration === undefined
      ? open
      : {
          files: open.files,
          document: updatedDocument(open.document, {
            action: update.action,
            theme: migration.theme,
            tokens: migration.tokens,
          }),
        },
    update,
  );
  if ("ok" in plan) return plan;
  const fonts = hostedFontsOf(plan.source);
  const fontFiles = await downloadMissingFontFiles(
    fonts,
    open.files.directory,
    providedFonts(migration),
  );
  if (isString(fontFiles)) return unsupported(fontFiles);
  const settled = readDesignFiles();
  if (settled.version !== open.files.version) return staleError(settled);
  const layerStale = layerStaleError(migration, settled.version);
  if (layerStale !== undefined) return layerStale;
  const changes = writeUpdate(open.files, plan, fonts, fontFiles, migration);
  Logging.Info(
    `[DMS] design/ updated (${changes.length} files): ${update.action}`,
  );
  return updatedResult(plan, changes, migration);
}
