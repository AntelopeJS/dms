import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import type {
  DesignDocument,
  DesignDraft,
  DesignEdits,
  FileChange,
  DesignOverlapChoices,
  DesignStructure,
  DesignUpdate,
  DesignUpdated,
  MutationOpts,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { z } from "zod";
import { designChange, getDesign, updateDesign } from "./design";
import {
  type DesignFiles,
  designDirectory,
  documentTexts,
  readDesignFiles,
  readDocument,
} from "./design-layout";
import {
  changedPointers,
  type DesignLeaves,
  designLeaves,
  documentOf,
  namedOverlaps,
  overlapOf,
  rebase,
  subtreeValue,
  withProjectSides,
} from "./design-leaves";
import { BRAND_DIRECTORY } from "./design-logos";
import { type DesignSystemName, designSystemDirectory } from "./design-systems";
import { FileBatch } from "./file-batch";
import { notFound, unsupported } from "./ops";
import {
  BASE_FILE,
  baseSchema,
  designEdits,
  designSystemOfMockup,
  DRAFT_DIRECTORY,
  type DraftBase,
  draftDirectory,
  draftPathProblem,
  hasMockup,
  jsonText,
  mockupsWithDrafts,
  MOCKUPS_DIRECTORY,
  readJson,
  removeEmptyFolders,
  savedFiles,
  stageMirror,
  staleError,
  UNDO_DIRECTORY,
  UNDO_FILE,
  undoDirectory,
  undoPathProblem,
  undoSchema,
  writeDesignEdits,
  writeUndo,
} from "./design-draft-files";
import { assetFiles, builderFiles } from "./design-system-files";

export { designEdits } from "./design-draft-files";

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
  /** The values the draft's files hold. */
  draft: DesignLeaves;
  /** The draft laid over `design/` as it is now: what an apply starts from. */
  merged: DesignLeaves;
  /** Each value an apply needs a side for, with its value when the draft started. */
  overlaps: DraftBase["overlaps"];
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
    return { project, base, draft, merged: draft, overlaps: base.overlaps };
  }
  const baseLeaves = designLeaves(base.document);
  const projectLeaves = designLeaves(project.document);
  const rebased = rebase(baseLeaves, projectLeaves, draft);
  const known = new Map(base.overlaps.map((o) => [o.pointer, o.base]));
  const texts = documentTexts(documentOf(rebased.leaves));
  const compilesAs = (leaves: DesignLeaves) =>
    !("ok" in designChange(project.files, documentTexts(documentOf(leaves))));
  const compiles =
    !("ok" in designChange(project.files, texts)) &&
    compilesAs(
      withProjectSides(rebased.leaves, projectLeaves, rebased.overlaps),
    );
  const named = namedOverlaps(baseLeaves, draft, rebased, compiles);
  for (const pointer of named) {
    if (!known.has(pointer)) {
      known.set(pointer, subtreeValue(baseLeaves, pointer));
    }
  }
  const overlaps = [...known].map(([pointer, value]) => ({
    pointer,
    base: value,
  }));
  if (!compiles) {
    return { project, base, draft, merged: rebased.leaves, overlaps };
  }
  const followed: DraftBase = {
    version: project.files.version,
    document: project.document,
    assets: assetFiles(project.files.directory),
    overlaps,
  };
  writeFollowed(mockup, project, base, followed, texts);
  return {
    project,
    base: followed,
    draft: rebased.leaves,
    merged: rebased.leaves,
    overlaps,
  };
}

/** Writes the draft as it follows `design/`: its values, the logo and font files `design/` gained, and its base. */
function writeFollowed(
  mockup: string,
  project: Project,
  base: DraftBase,
  followed: DraftBase,
  texts: ReadonlyMap<string, string | null>,
): void {
  const directory = draftDirectory(mockup);
  const batch = new FileBatch();
  for (const [file, text] of texts) {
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
}

function draftState(mockup: string, open: OpenDraft | undefined): DesignDraft {
  if (open === undefined) {
    return { mockup, exists: false, changes: [], overlaps: [] };
  }
  const project = designLeaves(open.project.document);
  return {
    mockup,
    exists: true,
    changes: changedPointers(project, open.merged),
    overlaps: open.overlaps
      .map(({ pointer, base }) =>
        overlapOf(pointer, base, project, open.merged),
      )
      .filter(({ project: value, draft }) => !isDeepStrictEqual(value, draft)),
  };
}

/** Why `mockup` cannot hold a draft: no such mockup, or a draft or undo folder reached through a link. */
function mockupProblem(mockup: string): OpResult<never> | undefined {
  if (!hasMockup(mockup)) return notFound(`${MOCKUPS_DIRECTORY}/${mockup}`);
  const problem = draftPathProblem(mockup) ?? undoPathProblem(mockup);
  return problem === undefined ? undefined : unsupported(problem);
}

function openMockup(
  mockup: string,
): { project: Project; open: OpenDraft | undefined } | OpResult<never> {
  const refused = mockupProblem(mockup);
  if (refused !== undefined) return refused;
  const project = openProject();
  if ("ok" in project) return project;
  return { project, open: followProject(mockup, project) };
}

/** The folder of the design system `mockup` draws with, or `design/` when no mockup has the name. */
function systemDirectoryOf(mockup: string): string {
  const system = designSystemOfMockup(mockup);
  return system === undefined
    ? designDirectory()
    : designSystemDirectory(system);
}

/**
 * The design directory a compile for `mockup` reads: its draft, following
 * `design/`, while it holds one, else the folder of the design system its
 * spec names (the platform system's without one). `design/` with no mockup,
 * or when the name is not a mockup's.
 */
export function designDirectoryFor(mockup: string | undefined): string {
  if (mockup === undefined) return designDirectory();
  const opened = openMockup(mockup);
  return "ok" in opened || opened.open === undefined
    ? systemDirectoryOf(mockup)
    : draftDirectory(mockup);
}

/**
 * What `mockup` reads of the design: its draft while it holds one, else the
 * design system its spec names. Undefined when no mockup has the name.
 */
export function mockupDesignRead(
  mockup: string,
): { system: DesignSystemName; draft: boolean } | undefined {
  const system = designSystemOfMockup(mockup);
  if (system === undefined) return undefined;
  const opened = openMockup(mockup);
  return {
    system,
    draft: !("ok" in opened) && opened.open !== undefined,
  };
}

/**
 * The design `mockup` reads: its draft, following `design/`, while it holds
 * one, else the design system its spec names. A `design/` the builder cannot
 * write, such as one laid out by hand, leaves no draft to follow, so the
 * system reads as it is, not editable and with no draft, as a read with no
 * mockup does.
 */
export async function getDesignDraft(
  mockup: string,
): Promise<OpResult<DesignStructure>> {
  const refused = mockupProblem(mockup);
  if (refused !== undefined) return refused;
  const opened = openMockup(mockup);
  if ("ok" in opened) {
    return getDesign(systemDirectoryOf(mockup), {
      edits: designEdits(),
      draft: draftState(mockup, undefined),
    });
  }
  const draft = draftState(mockup, opened.open);
  return getDesign(
    draft.exists ? draftDirectory(mockup) : systemDirectoryOf(mockup),
    { edits: designEdits(), draft },
  );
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
  const untouched =
    readDesignFiles(draftDirectory(mockup)).version ===
    opened.project.files.version;
  const state = draftState(mockup, followProject(mockup, opened.project));
  if (
    (!result.ok && started && untouched) ||
    (result.ok && isEmptyDraft(state))
  ) {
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
  const kept = overlaps.filter((pointer) => keep[pointer] === "project");
  return documentOf(
    withProjectSides(open.merged, designLeaves(open.project.document), kept),
  );
}

function draftFiles(mockup: string): Map<string, Buffer> {
  const files = builderFiles(draftDirectory(mockup));
  const base = path.join(draftDirectory(mockup), BASE_FILE);
  files.set(BASE_FILE, fs.readFileSync(base));
  return files;
}

const LOGO_POINTER = "/theme/brand/logo/";
const LOGO_PATH = z.string();

/** The logo files a design points at, by relative path. */
function logoFiles(document: DesignDocument): Set<string> {
  const files = new Set<string>();
  for (const [pointer, value] of designLeaves(document)) {
    const file = LOGO_PATH.safeParse(value);
    if (pointer.startsWith(LOGO_POINTER) && file.success) files.add(file.data);
  }
  return files;
}

/**
 * Stages `design/` to hold the applied draft: its layout files as `texts`
 * say, the draft's logo and font files `design/` lacks or holds otherwise,
 * except a logo the applied theme no longer points at, and the removal of
 * the files `design/` held when the draft last followed it that the draft
 * removed.
 */
function stageAppliedFiles(
  batch: FileBatch,
  project: Project,
  base: DraftBase,
  directory: string,
  document: DesignDocument,
): void {
  const target = project.files.directory;
  const texts = documentTexts(document);
  for (const [file, text] of texts) {
    if (text !== null) batch.stageWrite(path.join(target, file), text);
    else if (fs.existsSync(path.join(target, file))) {
      batch.stageRemoval(path.join(target, file));
    }
  }
  const logos = logoFiles(document);
  const draft = new Set(assetFiles(directory));
  const present = new Set(assetFiles(target));
  for (const file of draft) {
    const relative = file.split(path.sep).join("/");
    const unused =
      relative.startsWith(`${BRAND_DIRECTORY}/`) && !logos.has(relative);
    if (!(unused && !present.has(file))) {
      batch.stageWrite(
        path.join(target, file),
        fs.readFileSync(path.join(directory, file)),
      );
    }
  }
  for (const file of base.assets) {
    if (present.has(file) && !draft.has(file)) {
      batch.stageRemoval(path.join(target, file));
    }
  }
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
  const chosen = chosenDocument(open, overlaps, keep);
  const change = designChange(project.files, documentTexts(chosen));
  if ("ok" in change) return change;
  const savedDraft = draftFiles(mockup);
  writeUndo(
    mockup,
    { kind: "applied", designVersion: change.version },
    { design: builderFiles(project.files.directory), draft: savedDraft },
  );
  const batch = new FileBatch();
  stageAppliedFiles(batch, project, open.base, directory, chosen);
  for (const file of savedDraft.keys()) {
    batch.stageRemoval(path.join(directory, file));
  }
  let changes: FileChange[];
  try {
    changes = batch.flush();
  } catch (error) {
    fs.rmSync(undoDirectory(mockup), { recursive: true, force: true });
    throw error;
  }
  removeEmptyFolders(directory);
  removeEmptyFolders(project.files.directory);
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

/**
 * Sets where the mockup editor writes the design system. Switching to
 * `direct` is refused while a mockup holds a draft that changes anything;
 * a draft that changes nothing is removed with the switch.
 */
export function setDesignEdits(edits: DesignEdits): OpResult<DesignEdits> {
  if (edits === "direct") {
    const states = mockupsWithDrafts().map((mockup) => {
      const opened = openMockup(mockup);
      return {
        mockup,
        empty:
          !("ok" in opened) && isEmptyDraft(draftState(mockup, opened.open)),
      };
    });
    const pending = states
      .filter(({ empty }) => !empty)
      .map(({ mockup }) => mockup);
    if (pending.length > 0) {
      return unsupported(
        `apply or discard the design drafts of ${pending.join(", ")} before editing design/ directly`,
      );
    }
    for (const { mockup } of states) removeDraft(mockup);
  }
  return writeDesignEdits(edits);
}
