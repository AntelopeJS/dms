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
  ColorMode,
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
import { withCategoryFallbacks } from "./design-font-stacks";
import {
  downloadGoogleFonts,
  orphanedGoogleFontFiles,
  requestedGoogleFamilies,
} from "./design-google-fonts";
import {
  BUILDER_THEME_FIELDS,
  type DesignFiles,
  DESIGN_DIRECTORY,
  designDirectory,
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
import type { ThemeMigrationPlan } from "./design-migration";
import {
  layerStaleError,
  pendingThemeLayer,
  providedFonts,
  stageLayerEdits,
  stageMigratedDesign,
  themeMigration,
} from "./design-migration-apply";
import { applyMergePatch, mergeTokens } from "./design-patch";
import { COLOR_MODES, designUpdateIssues } from "./design-update";
import { FileBatch, removeIfEmpty } from "./file-batch";
import { unsupported } from "./ops";
import { isString } from "./scalar-guards";

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
const NUXT_UI_NEUTRAL_PALETTE = "old-neutral";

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

/** What a read adds to the design it reads: where the editor writes, and the mockup's draft. */
export type DesignReadContext = Pick<DesignStructure, "edits" | "draft">;

export async function getDesign(
  directory: string,
  context: DesignReadContext,
): Promise<OpResult<DesignStructure>> {
  const files = readDesignFiles(directory);
  let source: DesignSource | undefined;
  const compiled = compileOver(dmsDefaultDesign(), () => {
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
    ...context,
  };
  const themeLayer =
    directory === designDirectory()
      ? await pendingThemeLayer(files.directory, source)
      : undefined;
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

function dashboardColors(compiled: CompiledDesign): DesignUpdated["colors"] {
  const colors: DesignUpdated["colors"] = {};
  for (const [role, palette] of Object.entries(compiled.uiColors)) {
    if (palette !== undefined) colors[role] = palette;
  }
  for (const [inputRole, role] of Object.entries(compiled.inputRoles)) {
    const palette = compiled.uiColors[role];
    if (palette !== undefined) colors[inputRole] = palette;
  }
  return colors;
}

function dashboardValues(
  compiled: CompiledDesign,
  mode: ColorMode,
): Map<string, string> {
  const values = new Map(Object.entries(compiled.resolved[mode]));
  const derive = (variable: string, value: string | undefined) => {
    if (value !== undefined && !values.has(variable)) {
      values.set(variable, value);
    }
  };
  for (const [inputRole, role] of Object.entries(compiled.inputRoles)) {
    const palette = compiled.uiColors[role];
    if (palette === undefined) continue;
    const name = palette === "neutral" ? NUXT_UI_NEUTRAL_PALETTE : palette;
    for (const shade of SHADES) {
      derive(
        `--ui-color-${inputRole}-${shade}`,
        values.get(`--color-${name}-${shade}`),
      );
    }
  }
  const step = mode === "light" ? 500 : 400;
  for (const color of Object.keys(dashboardColors(compiled))) {
    if (color !== "neutral") {
      derive(`--ui-${color}`, values.get(`--ui-color-${color}-${step}`));
    }
  }
  return values;
}

function changedValues(
  before: CompiledDesign,
  after: CompiledDesign,
): DesignUpdated["changed"] {
  const changed: DesignUpdated["changed"] = { light: {}, dark: {} };
  for (const mode of COLOR_MODES) {
    const old = dashboardValues(before, mode);
    for (const [variable, value] of dashboardValues(after, mode)) {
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
  directory: string,
  update: DesignUpdate,
  opts: MutationOpts | undefined,
): OpenDesign | OpResult<never> {
  const issues = updateIssues(update);
  if (issues.length > 0) return invalidConfig(issues);
  const files = readDesignFiles(directory);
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
  googleFamilies: string[];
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
    googleFamilies: requestedGoogleFamilies(
      priorSource(document),
      source,
      dms.sources,
      files.directory,
    ),
    before: compileOver(dms, () => parseTexts(files.texts)),
    after,
  };
}

function priorSource(document: DesignDocument): DesignSource | undefined {
  try {
    return parseTexts(documentTexts(document));
  } catch (error) {
    if (error instanceof DesignError) return undefined;
    throw error;
  }
}

function writeUpdate(
  files: DesignFiles,
  plan: PlannedUpdate,
  fonts: HostedFont[],
  fontFiles: readonly DownloadedFontFile[],
  migration: ThemeMigrationPlan | undefined,
): FileChange[] {
  const batch = new FileBatch();
  if (migration !== undefined) stageMigratedDesign(migration, batch);
  stageDocument(files, plan.texts, batch);
  for (const write of [...(plan.logos?.writes ?? []), ...fontFiles]) {
    batch.stageWrite(write.filePath, write.bytes);
  }
  for (const orphan of [
    ...(plan.logos?.removals ?? []),
    ...orphanedFontFiles(fonts, files.directory),
    ...orphanedGoogleFontFiles(plan.source, files.directory),
  ]) {
    batch.stageRemoval(orphan);
  }
  if (migration !== undefined) stageLayerEdits(migration, batch);
  const changes = batch.flush();
  for (const folder of [TOKEN_DIRECTORY, FONT_DIRECTORY, BRAND_DIRECTORY]) {
    removeIfEmpty(path.join(files.directory, folder));
  }
  return changes;
}

function designUpdated(
  texts: ReadonlyMap<string, string | null>,
  before: CompiledDesign | readonly DesignIssue[],
  after: CompiledDesign,
): DesignUpdated {
  const written = new Map<string, string>();
  for (const [file, text] of texts) if (text !== null) written.set(file, text);
  return {
    version: designVersion(written),
    colors: dashboardColors(after),
    changed: isCompiled(before)
      ? changedValues(before, after)
      : {
          light: Object.fromEntries(dashboardValues(after, "light")),
          dark: Object.fromEntries(dashboardValues(after, "dark")),
        },
  };
}

/**
 * What writing `texts` over `files` changes, compiled over the DMS default,
 * or the issues of a design that does not compile.
 */
export function designChange(
  files: DesignFiles,
  texts: ReadonlyMap<string, string | null>,
): DesignUpdated | OpResult<never> {
  const dms = dmsDefaultDesign();
  const after = compileOver(dms, () => parseTexts(texts));
  if (!isCompiled(after)) return invalidConfig(designIssues(after));
  return designUpdated(
    texts,
    compileOver(dms, () => parseTexts(files.texts)),
    after,
  );
}

function updatedResult(
  plan: PlannedUpdate,
  changes: FileChange[],
  migration: ThemeMigrationPlan | undefined,
): OpResult<DesignUpdated> {
  const result: OpResult<DesignUpdated> = {
    ok: true,
    data: designUpdated(plan.texts, plan.before, plan.after),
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

/** What a design would compile to, nothing written: the palette of each role, the light and dark values at each contrast, the public variables, and the rules of the atom settings for the mockup editor's design surfaces. */
export type DesignPreview = Pick<
  CompiledDesignValues,
  "colors" | "values" | "increasedContrast"
> & { publicVariables: readonly PublicVariable[]; componentsCss: string };

/** What `document` compiles to over the DMS default, nothing written. */
export function previewDocument(
  document: DesignDocument,
): OpResult<DesignPreview> {
  const compiled = compileOver(dmsDefaultDesign(), () =>
    parseTexts(documentTexts(document)),
  );
  if (!isCompiled(compiled)) return invalidConfig(designIssues(compiled));
  const { colors, values, increasedContrast } = compiledValues(compiled);
  return {
    ok: true,
    data: {
      colors,
      values,
      increasedContrast,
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

/** Applies `update` to the design system in `directory`, `design/` or a mockup's draft, named `label` in the log. */
export async function updateDesign(
  directory: string,
  label: string,
  update: DesignUpdate,
  opts?: MutationOpts,
): Promise<OpResult<DesignUpdated>> {
  const open = openForUpdate(directory, update, opts);
  if ("ok" in open) return open;
  const requested = await themeMigration(update, open.files);
  if ("designIssues" in requested) {
    return invalidConfig(designIssues(requested.designIssues));
  }
  const migration = requested.plan;
  const opened =
    migration === undefined
      ? open
      : {
          files: open.files,
          document: updatedDocument(open.document, {
            action: update.action,
            theme: migration.theme,
            tokens: migration.tokens,
          }),
        };
  const planned = planUpdate(opened, update);
  if ("ok" in planned) return planned;
  const google = await downloadGoogleFonts(
    planned.googleFamilies,
    open.files.directory,
  );
  if (isString(google)) return unsupported(google);
  const completed = withCategoryFallbacks(
    update,
    new Map(google.map(({ family, category }) => [family, category])),
  );
  const plan = completed === update ? planned : planUpdate(opened, completed);
  if ("ok" in plan) return plan;
  const fonts = hostedFontsOf(plan.source);
  const fontFiles = await downloadMissingFontFiles(
    fonts,
    open.files.directory,
    providedFonts(migration),
  );
  if (isString(fontFiles)) return unsupported(fontFiles);
  const settled = readDesignFiles(directory);
  if (settled.version !== open.files.version) return staleError(settled);
  const layerStale = layerStaleError(migration, settled.version);
  if (layerStale !== undefined) return layerStale;
  const changes = writeUpdate(
    open.files,
    plan,
    fonts,
    [...fontFiles, ...google.flatMap(({ files }) => files)],
    migration,
  );
  Logging.Info(
    `[DMS] ${label} updated (${changes.length} files): ${update.action}`,
  );
  return updatedResult(plan, changes, migration);
}
