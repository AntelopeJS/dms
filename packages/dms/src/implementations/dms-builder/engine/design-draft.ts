import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import type {
  DesignDocument,
  DesignDraft,
  DesignEdits,
  DesignOverlapChoices,
  DesignStructure,
  DesignUpdate,
  DesignUpdated,
  MutationOpts,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { designChange, getDesign, updateDesign } from "./design";
import { FONT_DIRECTORY } from "./design-fonts";
import {
  type DesignFiles,
  designDirectory,
  documentTexts,
  LAYOUT_FILES,
  readDesignFiles,
  readDocument,
} from "./design-layout";
import {
  changedPointers,
  type DesignLeaves,
  designLeaves,
  documentOf,
  leafValue,
  overlapOf,
  rebase,
} from "./design-leaves";
import { BRAND_DIRECTORY } from "./design-logos";
import { jsonObjectSchema, jsonValue } from "./design-update";
import { FileBatch, removeIfEmpty } from "./file-batch";
import { notFound, unsupported } from "./ops";
import { resolveProjectPath } from "./project";

const MOCKUPS_DIRECTORY = "mockups";
const SPEC_FILE = "spec.json";
const SETTINGS_FILE = "settings.json";
const DRAFT_DIRECTORY = "design-draft";
const BASE_FILE = "base.json";
const UNDO_DIRECTORY = path.join(".antelope", "design-drafts");
const UNDO_FILE = "undo.json";
const ASSET_DIRECTORIES = [BRAND_DIRECTORY, FONT_DIRECTORY];
const MOCKUP_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/u;

const documentSchema = z.object({
  theme: jsonObjectSchema,
  vision: z.string().optional(),
  tokens: z.object({
    base: jsonObjectSchema,
    light: jsonObjectSchema,
    dark: jsonObjectSchema,
  }),
});

const baseSchema = z.object({
  version: z.string(),
  document: documentSchema,
  assets: z.array(z.string()),
  overlaps: z.array(z.object({ pointer: z.string(), base: jsonValue })),
});

/**
 * `design/` as the draft last followed it: its version, values and asset
 * files, and the overlaps found when it moved, with their value before.
 */
type DraftBase = z.infer<typeof baseSchema>;

const settingsSchema = z.looseObject({
  designEdits: z.enum(["draft", "direct"]).optional(),
});

const undoSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("applied"), designVersion: z.string() }),
  z.object({ kind: z.literal("discarded") }),
]);

function mockupsDirectory(): string {
  return path.join(resolveProjectPath(), MOCKUPS_DIRECTORY);
}

function draftDirectory(mockup: string): string {
  return path.join(mockupsDirectory(), mockup, DRAFT_DIRECTORY);
}

function undoDirectory(mockup: string): string {
  return path.join(resolveProjectPath(), UNDO_DIRECTORY, mockup);
}

function hasMockup(mockup: string): boolean {
  return (
    MOCKUP_NAME.test(mockup) &&
    fs.existsSync(path.join(mockupsDirectory(), mockup, SPEC_FILE))
  );
}

function staleError(ref: string, currentVersion: string): OpResult<never> {
  return { ok: false, error: { code: "stale", ref, currentVersion } };
}

function readJson<T>(filePath: string, schema: z.ZodType<T>): T | undefined {
  try {
    const parsed = schema.safeParse(
      JSON.parse(fs.readFileSync(filePath, "utf8")),
    );
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** What the draft engine keeps in a JSON file of its own. */
type DraftJson =
  | DraftBase
  | z.infer<typeof settingsSchema>
  | z.infer<typeof undoSchema>;

function jsonText(value: DraftJson): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Where the mockup editor writes the design system: `mockups/settings.json`'s `designEdits`, `draft` without one. */
export function designEdits(): DesignEdits {
  return (
    readJson(path.join(mockupsDirectory(), SETTINGS_FILE), settingsSchema)
      ?.designEdits ?? "draft"
  );
}

/** The mockups that hold a draft, by name. */
export function mockupsWithDrafts(): string[] {
  const directory = mockupsDirectory();
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        fs.existsSync(path.join(directory, entry.name, DRAFT_DIRECTORY)),
    )
    .map((entry) => entry.name)
    .sort();
}

export function setDesignEdits(edits: DesignEdits): OpResult<DesignEdits> {
  const drafts = edits === "direct" ? mockupsWithDrafts() : [];
  if (drafts.length > 0) {
    return unsupported(
      `apply or discard the design drafts of ${drafts.join(", ")} before editing design/ directly`,
    );
  }
  const filePath = path.join(mockupsDirectory(), SETTINGS_FILE);
  const settings = readJson(filePath, settingsSchema) ?? {};
  settings.designEdits = edits;
  const batch = new FileBatch();
  batch.stageWrite(filePath, jsonText(settings));
  return { ok: true, data: edits, changes: batch.flush() };
}

/** The relative paths of the logo and font files of a design directory. */
function assetFiles(directory: string): string[] {
  return ASSET_DIRECTORIES.flatMap((folder) => {
    const assets = path.join(directory, folder);
    if (!fs.existsSync(assets)) return [];
    return fs
      .readdirSync(assets, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(folder, entry.name));
  }).sort();
}

/** Every file the builder owns in a design directory, by relative path. */
function builderFiles(directory: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const file of [...LAYOUT_FILES, ...assetFiles(directory)]) {
    const filePath = path.join(directory, file);
    if (fs.existsSync(filePath) && fs.lstatSync(filePath).isFile()) {
      files.set(file, fs.readFileSync(filePath));
    }
  }
  return files;
}

/** Stages `directory` to hold exactly `files` among the files the builder owns. */
function stageMirror(
  batch: FileBatch,
  directory: string,
  files: ReadonlyMap<string, Buffer>,
): void {
  for (const file of builderFiles(directory).keys()) {
    if (!files.has(file)) batch.stageRemoval(path.join(directory, file));
  }
  for (const [file, bytes] of files) {
    batch.stageWrite(path.join(directory, file), bytes);
  }
}

function removeEmptyFolders(directory: string): void {
  for (const folder of ["tokens", ...ASSET_DIRECTORIES]) {
    removeIfEmpty(path.join(directory, folder));
  }
  removeIfEmpty(directory);
}

interface Project {
  files: DesignFiles;
  document: DesignDocument;
}

function openProject(): Project | OpResult<never> {
  const files = readDesignFiles();
  const read = readDocument(files);
  if (read.kind === "document") return { files, document: read.document };
  return unsupported(
    read.kind === "layout"
      ? `${files.directory} is not laid out the way the builder writes it: ${read.reason}`
      : `${read.problem.file} ${read.problem.message}`,
  );
}

function readBase(mockup: string): DraftBase | undefined {
  return readJson(path.join(draftDirectory(mockup), BASE_FILE), baseSchema);
}

function stageBase(batch: FileBatch, mockup: string, base: DraftBase): void {
  batch.stageWrite(
    path.join(draftDirectory(mockup), BASE_FILE),
    jsonText(base),
  );
}

function draftDocument(mockup: string): DesignDocument | undefined {
  const read = readDocument(readDesignFiles(draftDirectory(mockup)));
  return read.kind === "document" ? read.document : undefined;
}

interface OpenDraft {
  project: Project;
  base: DraftBase;
  draft: DesignLeaves;
}

/**
 * The mockup's draft, laid over `design/` as it is now: when `design/` moved
 * since the draft last followed it, the draft takes every value it did not
 * change itself, and the logo and font files `design/` gained, and records
 * the values both changed as overlaps.
 */
function followProject(
  mockup: string,
  project: Project,
): OpenDraft | undefined {
  const base = readBase(mockup);
  const document = draftDocument(mockup);
  if (base === undefined || document === undefined) return undefined;
  const draft = designLeaves(document);
  if (base.version === project.files.version) {
    return { project, base, draft };
  }
  const baseLeaves = designLeaves(base.document);
  const projectLeaves = designLeaves(project.document);
  const rebased = rebase(baseLeaves, projectLeaves, draft);
  const directory = draftDirectory(mockup);
  const known = new Map(base.overlaps.map((o) => [o.pointer, o.base]));
  for (const pointer of rebased.overlaps) {
    if (!known.has(pointer)) known.set(pointer, leafValue(baseLeaves, pointer));
  }
  const followed: DraftBase = {
    version: project.files.version,
    document: project.document,
    assets: assetFiles(project.files.directory),
    overlaps: [...known].map(([pointer, value]) => ({ pointer, base: value })),
  };
  const batch = new FileBatch();
  for (const [file, text] of documentTexts(documentOf(rebased.leaves))) {
    const filePath = path.join(directory, file);
    if (text === null) batch.stageRemoval(filePath);
    else batch.stageWrite(filePath, text);
  }
  const draftAssets = new Set(assetFiles(directory));
  for (const file of followed.assets) {
    if (!base.assets.includes(file) && !draftAssets.has(file)) {
      batch.stageWrite(
        path.join(directory, file),
        fs.readFileSync(path.join(project.files.directory, file)),
      );
    }
  }
  stageBase(batch, mockup, followed);
  batch.flush();
  return { project, base: followed, draft: rebased.leaves };
}

function draftState(mockup: string, open: OpenDraft | undefined): DesignDraft {
  if (open === undefined) {
    return { mockup, exists: false, changes: [], overlaps: [] };
  }
  const project = designLeaves(open.project.document);
  return {
    mockup,
    exists: true,
    changes: changedPointers(project, open.draft),
    overlaps: open.base.overlaps
      .map(({ pointer, base }) => overlapOf(pointer, base, project, open.draft))
      .filter(({ project: value, draft }) => !isDeepStrictEqual(value, draft)),
  };
}

function openMockup(
  mockup: string,
): { project: Project; open: OpenDraft | undefined } | OpResult<never> {
  if (!hasMockup(mockup)) return notFound(`${MOCKUPS_DIRECTORY}/${mockup}`);
  const project = openProject();
  if ("ok" in project) return project;
  return { project, open: followProject(mockup, project) };
}

export async function getDesignDraft(
  mockup: string,
): Promise<OpResult<DesignStructure>> {
  const opened = openMockup(mockup);
  if ("ok" in opened) return opened;
  const draft = draftState(mockup, opened.open);
  return getDesign(draft.exists ? draftDirectory(mockup) : designDirectory(), {
    edits: designEdits(),
    draft,
  });
}

function startDraft(mockup: string, project: Project): void {
  const batch = new FileBatch();
  const directory = draftDirectory(mockup);
  for (const [file, bytes] of builderFiles(project.files.directory)) {
    batch.stageWrite(path.join(directory, file), bytes);
  }
  stageBase(batch, mockup, {
    version: project.files.version,
    document: project.document,
    assets: assetFiles(project.files.directory),
    overlaps: [],
  });
  batch.flush();
}

function removeDraft(mockup: string): void {
  fs.rmSync(draftDirectory(mockup), { recursive: true, force: true });
}

/**
 * Applies `update` to the mockup's draft, started as a copy of `design/` when
 * the mockup has none. A draft its update leaves equal to `design/` is
 * removed: it changes nothing, and reads as `design/` again.
 */
export async function updateDesignDraft(
  mockup: string,
  update: DesignUpdate,
  opts: MutationOpts | undefined,
): Promise<OpResult<DesignUpdated>> {
  if (designEdits() === "direct") {
    return unsupported(
      "the project's design edits are direct: update design/ without a mockup",
    );
  }
  if (update.migrateThemeLayer) {
    return unsupported("a draft cannot move the theme layer: update design/");
  }
  const opened = openMockup(mockup);
  if ("ok" in opened) return opened;
  const started = opened.open === undefined;
  if (started) {
    const expected = opts?.expectedVersion;
    if (expected !== undefined && expected !== opened.project.files.version) {
      return staleError(
        opened.project.files.directory,
        opened.project.files.version,
      );
    }
    startDraft(mockup, opened.project);
  }
  const result = await updateDesign(
    draftDirectory(mockup),
    `design draft of ${mockup}`,
    update,
    opts,
  );
  const after = followProject(mockup, opened.project);
  const state = draftState(mockup, after);
  if ((!result.ok && started) || (result.ok && isEmptyDraft(state))) {
    removeDraft(mockup);
  }
  return result;
}

function isEmptyDraft(draft: DesignDraft): boolean {
  return draft.changes.length === 0 && draft.overlaps.length === 0;
}

/** The draft's values with each overlap set to the side `keep` chooses. */
function chosenDocument(
  open: OpenDraft,
  overlaps: readonly string[],
  keep: DesignOverlapChoices,
): DesignDocument {
  const leaves = new Map(open.draft);
  const project = designLeaves(open.project.document);
  for (const pointer of overlaps) {
    if (keep[pointer] !== "project") continue;
    const value = project.get(pointer);
    if (value === undefined) leaves.delete(pointer);
    else leaves.set(pointer, value);
  }
  return documentOf(leaves);
}

function writeUndo(
  mockup: string,
  record: z.infer<typeof undoSchema>,
  saved: Record<string, ReadonlyMap<string, Buffer>>,
): void {
  const directory = undoDirectory(mockup);
  fs.rmSync(directory, { recursive: true, force: true });
  for (const [folder, files] of Object.entries(saved)) {
    for (const [file, bytes] of files) {
      const filePath = path.join(directory, folder, file);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, bytes);
    }
  }
  fs.writeFileSync(path.join(directory, UNDO_FILE), jsonText(record));
}

function draftFiles(mockup: string): Map<string, Buffer> {
  const files = builderFiles(draftDirectory(mockup));
  const base = path.join(draftDirectory(mockup), BASE_FILE);
  files.set(BASE_FILE, fs.readFileSync(base));
  return files;
}

/**
 * Writes the mockup's draft to `design/` in one batch with the draft's
 * removal: its values, each overlap as `keep` chooses, and its logo and font
 * files. What `design/` and the draft held is kept aside for
 * {@link restoreDesignDraft}.
 */
export function applyDesignDraft(
  mockup: string,
  opts: (MutationOpts & { keep?: DesignOverlapChoices }) | undefined,
): OpResult<DesignUpdated> {
  const opened = openMockup(mockup);
  if ("ok" in opened) return opened;
  const { open, project } = opened;
  if (open === undefined)
    return notFound(`${MOCKUPS_DIRECTORY}/${mockup}/${DRAFT_DIRECTORY}`);
  const directory = draftDirectory(mockup);
  const draftVersion = readDesignFiles(directory).version;
  const expected = opts?.expectedVersion;
  if (expected !== undefined && expected !== draftVersion) {
    return staleError(directory, draftVersion);
  }
  const overlaps = draftState(mockup, open).overlaps.map((o) => o.pointer);
  const keep = opts?.keep ?? {};
  const unchosen = overlaps.filter((pointer) => keep[pointer] === undefined);
  if (unchosen.length > 0) {
    return unsupported(
      `choose project or draft for each value both changed: ${unchosen.join(", ")}`,
    );
  }
  const texts = documentTexts(chosenDocument(open, overlaps, keep));
  const change = designChange(project.files, texts);
  if ("ok" in change) return change;
  const savedDesign = builderFiles(project.files.directory);
  const savedDraft = draftFiles(mockup);
  const files = new Map(
    [...builderFiles(directory)].filter(([file]) => !texts.has(file)),
  );
  for (const [file, text] of texts) {
    if (text !== null) files.set(file, Buffer.from(text, "utf8"));
  }
  const batch = new FileBatch();
  stageMirror(batch, project.files.directory, files);
  for (const file of savedDraft.keys()) {
    batch.stageRemoval(path.join(directory, file));
  }
  const changes = batch.flush();
  removeEmptyFolders(directory);
  removeEmptyFolders(project.files.directory);
  writeUndo(
    mockup,
    { kind: "applied", designVersion: change.version },
    { design: savedDesign, draft: savedDraft },
  );
  return { ok: true, data: change, changes };
}

export function discardDesignDraft(mockup: string): OpResult<DesignDraft> {
  const opened = openMockup(mockup);
  if ("ok" in opened) return opened;
  if (opened.open === undefined) {
    return notFound(`${MOCKUPS_DIRECTORY}/${mockup}/${DRAFT_DIRECTORY}`);
  }
  writeUndo(mockup, { kind: "discarded" }, { draft: draftFiles(mockup) });
  removeDraft(mockup);
  return { ok: true, data: draftState(mockup, undefined), changes: [] };
}

function savedFiles(directory: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  if (!fs.existsSync(directory)) return files;
  for (const entry of fs.readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const filePath = path.join(entry.parentPath, entry.name);
    files.set(path.relative(directory, filePath), fs.readFileSync(filePath));
  }
  return files;
}

/**
 * Takes back the last apply or discard of the mockup's draft: the draft as it
 * was, and for an apply `design/` as it was, unless `design/` changed since.
 */
export function restoreDesignDraft(mockup: string): OpResult<DesignDraft> {
  const opened = openMockup(mockup);
  if ("ok" in opened) return opened;
  const directory = undoDirectory(mockup);
  const record = readJson(path.join(directory, UNDO_FILE), undoSchema);
  const ref = `${UNDO_DIRECTORY}/${mockup}`;
  if (record === undefined) return notFound(ref);
  if (opened.open !== undefined) {
    return unsupported(
      `${mockup} holds a newer draft: apply or discard it first`,
    );
  }
  const current = opened.project.files;
  if (record.kind === "applied" && record.designVersion !== current.version) {
    return staleError(ref, current.version);
  }
  const batch = new FileBatch();
  if (record.kind === "applied") {
    stageMirror(
      batch,
      current.directory,
      savedFiles(path.join(directory, "design")),
    );
  }
  for (const [file, bytes] of savedFiles(path.join(directory, "draft"))) {
    batch.stageWrite(path.join(draftDirectory(mockup), file), bytes);
  }
  const changes = batch.flush();
  removeEmptyFolders(current.directory);
  fs.rmSync(directory, { recursive: true, force: true });
  const reopened = openMockup(mockup);
  if ("ok" in reopened) return reopened;
  return { ok: true, data: draftState(mockup, reopened.open), changes };
}
