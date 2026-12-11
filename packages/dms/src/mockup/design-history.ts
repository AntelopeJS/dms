import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import type {
  DesignDocument,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import { Logging } from "@antelopejs/interface-core/logging";
import { z } from "zod";
import { logoContentType } from "../implementations/dms-builder/engine/design-logo-files";
import {
  DEFAULT_DESIGN_SYSTEM,
  type DesignSystemName,
  designSystemDirectory,
  designSystemNameSchema,
  listDesignSystems,
} from "../implementations/dms-builder/engine/design-systems";
import type { DesignPreview } from "../implementations/dms-builder/engine/design-outputs";
import { MISSING_FILE, parseFsError, writeAtomically } from "./files";
import {
  type DesignUse,
  listVersionsIn,
  type MockupAuthor,
  type MockupVersion,
  type MockupVersionSummary,
  type MockupWriteGroup,
  newestVersionIn,
  readVersionIn,
  readVersionsIn,
  recordIn,
} from "./history";
import type { JsonObject } from "./model";
import { queued } from "./queue";

export type { DesignUse } from "./history";

const BLOBS_DIRECTORY = "blobs";
const SHA256_HEX = /^[0-9a-f]{64}$/;
const FIRST_STATE = "First recorded state";
const OUTSIDE_CHANGE = "Changed outside the editor";

const filesSchema = z.object({
  files: z.record(z.string().min(1), z.string().regex(SHA256_HEX)),
});

/** The design versions the routes of `/api/mockup-design` read and write, over the project `projectRoot` names. */
export interface DesignHistoryOperations {
  /** The listed design system `name` names, or undefined for an invalid or unlisted name. */
  system(
    name: string,
  ): { name: DesignSystemName; platform: boolean } | undefined;
  /** {@link writeWithHistory}: runs a write to `system` and keeps what it replaced and what it made. */
  write<Result>(
    system: DesignSystemName,
    write: DesignWrite,
    run: () => Promise<OpResult<Result>>,
  ): Promise<OpResult<Result>>;
  list(system: DesignSystemName): Promise<MockupVersionSummary[]>;
  read(
    system: DesignSystemName,
    seq: number,
  ): Promise<OpResult<DesignVersionAnswer>>;
  restore(
    system: DesignSystemName,
    seq: number,
  ): Promise<OpResult<{ seq: number }>>;
}

/** The design version of a mockup version, with whether it is still its system's newest version and whether the system is the platform's. */
export interface MockupDesignState extends DesignUse {
  current: boolean;
  platform: boolean;
}

/** What `GET /api/mockup-design/systems/:system/history/:seq` answers. */
export interface DesignVersionAnswer {
  seq: number;
  at: string;
  by: MockupAuthor;
  summary: string;
  parent?: number;
  /** The system's newest version after the files were kept: the version is the system as it is when equal. */
  current: number;
  /** What the version compiles to, as `POST /api/mockup-design/preview` answers it. */
  preview: DesignPreview;
  /** Its document, when the builder can read its layout. */
  document?: DesignDocument;
  /** Each file of its `brand/` folder as a `data:` URL, keyed `brand/<file>`. */
  logos: Record<string, string>;
}

/** How a write to a design system describes itself. */
export interface DesignWrite {
  by: MockupAuthor;
  summary: string;
  /** The write group of a gesture: its writes fold into one version while it stays the newest. */
  group?: MockupWriteGroup;
}

/** Where the versions of the design system `system` live: `.antelope/design-history/<system>` at the project root, out of the project's git tree. */
export function designHistoryDirectory(
  projectRoot: string,
  system: string,
): string {
  return join(projectRoot, ".antelope", "design-history", system);
}

function locked<Result>(
  projectRoot: string,
  system: string,
  task: (directory: string) => Promise<Result>,
): Promise<Result> {
  const directory = designHistoryDirectory(projectRoot, system);
  return queued(directory, () => task(directory));
}

/** The engine modules a design version is read, compiled and restored with, loaded when first needed so a start that never reads a design never loads the builder's compiler. */
async function engine() {
  const [files, layout, batch, outputs] = await Promise.all([
    import("../implementations/dms-builder/engine/design-draft-files"),
    import("../implementations/dms-builder/engine/design-layout"),
    import("../implementations/dms-builder/engine/file-batch"),
    import("../implementations/dms-builder/engine/design-outputs"),
  ]);
  return { files, layout, batch, outputs };
}

function digest(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function blobPath(directory: string, hash: string): string {
  return join(directory, BLOBS_DIRECTORY, hash);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return false;
    throw error;
  }
}

async function currentFiles(
  projectRoot: string,
  system: DesignSystemName,
): Promise<Map<string, Buffer>> {
  const { files } = await engine();
  return files.builderFiles(designSystemDirectory(system, projectRoot));
}

/** Writes each file as a blob named after its bytes, once, then records the version that names them and drops the blobs no kept version names. */
async function recordFiles(
  directory: string,
  files: ReadonlyMap<string, Buffer>,
  options: Parameters<typeof recordIn>[2],
): Promise<MockupVersion | undefined> {
  await mkdir(join(directory, BLOBS_DIRECTORY), { recursive: true });
  const named: Record<string, string> = {};
  for (const [file, bytes] of files) {
    const hash = digest(bytes);
    named[file] = hash;
    if (!(await exists(blobPath(directory, hash)))) {
      await writeAtomically(blobPath(directory, hash), bytes);
    }
  }
  const spec: JsonObject = { files: named };
  const recorded = await recordIn(directory, spec, options);
  if (recorded) await pruneBlobs(directory);
  return recorded;
}

function namedHashes(version: MockupVersion): string[] {
  const parsed = filesSchema.safeParse(version.spec);
  return parsed.success ? Object.values(parsed.data.files) : [];
}

async function pruneBlobs(directory: string): Promise<void> {
  const kept = new Set((await readVersionsIn(directory)).flatMap(namedHashes));
  const blobs = await readdir(join(directory, BLOBS_DIRECTORY));
  await Promise.all(
    blobs
      .filter((blob) => !kept.has(blob))
      .map((blob) =>
        rm(join(directory, BLOBS_DIRECTORY, blob), { force: true }),
      ),
  );
}

async function newestIn(directory: string): Promise<MockupVersion | undefined> {
  return (await readVersionsIn(directory)).at(-1);
}

/** Records the files now on disk as a version by `disk` when they differ from the newest version's, and answers the newest. */
async function keepIn(
  projectRoot: string,
  system: DesignSystemName,
  directory: string,
  files?: ReadonlyMap<string, Buffer>,
): Promise<MockupVersion> {
  const newest = await newestIn(directory);
  const recorded = await recordFiles(
    directory,
    files ?? (await currentFiles(projectRoot, system)),
    {
      by: "disk",
      sealed: true,
      summary: newest ? OUTSIDE_CHANGE : FIRST_STATE,
    },
  );
  const kept = recorded ?? newest;
  if (!kept) throw new Error(`design system "${system}" recorded no version`);
  return kept;
}

/**
 * Records the files of the design system `system` as a version by `disk`
 * when they differ from its newest version's (the first is "First recorded
 * state", the others "Changed outside the editor"), and answers the newest
 * version.
 */
export function keepDesign(
  projectRoot: string,
  system: DesignSystemName,
): Promise<DesignUse> {
  return locked(projectRoot, system, async (directory) => {
    const { seq } = await keepIn(projectRoot, system, directory);
    return { system, seq };
  });
}

/**
 * Records the files of the design system `system` after a write landed in
 * them, by `write.by`: a version of its own, unless the write carries a
 * `group`, which folds it into the newest version of the same group. The
 * files the write replaced, `before`, are kept first as a version by `disk`
 * when they differ from the newest version's, so the state an edit replaced
 * can be restored.
 */
export function recordDesignWrite(
  projectRoot: string,
  system: DesignSystemName,
  { by, summary, group }: DesignWrite,
  before?: ReadonlyMap<string, Buffer>,
): Promise<void> {
  return locked(projectRoot, system, async (directory) => {
    if (before) await keepIn(projectRoot, system, directory, before);
    await recordFiles(directory, await currentFiles(projectRoot, system), {
      by,
      summary,
      ...(group === undefined ? { sealed: true } : { group }),
    });
  });
}

/** The versions of the design system `system`, newest first, after the files on disk are kept. */
export async function listDesignVersions(
  projectRoot: string,
  system: DesignSystemName,
): Promise<MockupVersionSummary[]> {
  await keepDesign(projectRoot, system);
  const versions = await listVersionsIn(
    designHistoryDirectory(projectRoot, system),
  );
  return versions.map(({ pages: _pages, ...summary }) => summary);
}

const SEGMENT = /^[^/\\]+$/;

function isSafePath(file: string): boolean {
  return file
    .split("/")
    .every(
      (segment) => SEGMENT.test(segment) && segment !== "." && segment !== "..",
    );
}

async function readBlob(
  directory: string,
  hash: string,
): Promise<Buffer | undefined> {
  try {
    return await readFile(blobPath(directory, hash));
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return undefined;
    throw error;
  }
}

async function readFilesIn(
  directory: string,
  seq: number,
): Promise<{ version: MockupVersion; files: Map<string, Buffer> } | undefined> {
  const version = await readVersionIn(directory, seq);
  const parsed = filesSchema.safeParse(version?.spec);
  if (!version || !parsed.success) return undefined;
  const read = await Promise.all(
    Object.entries(parsed.data.files).map(async ([file, hash]) => {
      const bytes = isSafePath(file)
        ? await readBlob(directory, hash)
        : undefined;
      return bytes && ([file, bytes] as const);
    }),
  );
  const files = new Map<string, Buffer>();
  for (const entry of read) {
    if (!entry) return undefined;
    files.set(entry[0], entry[1]);
  }
  return { version, files };
}

/** Version `seq` of the design system `system` with its files' bytes, or undefined when there is none with that number or a file of it is gone. */
export function readDesignVersion(
  projectRoot: string,
  system: DesignSystemName,
  seq: number,
): Promise<{ version: MockupVersion; files: Map<string, Buffer> } | undefined> {
  return readFilesIn(designHistoryDirectory(projectRoot, system), seq);
}

function notFound<T>(ref: string): OpResult<T> {
  return { ok: false, error: { code: "not_found", ref } };
}

function layoutTexts(
  files: ReadonlyMap<string, Buffer>,
  layoutFiles: readonly string[],
): Map<string, string> {
  return new Map(
    layoutFiles.flatMap((file) => {
      const bytes = files.get(file);
      return bytes === undefined
        ? []
        : [[file, bytes.toString("utf8")] as const];
    }),
  );
}

function logosOf(files: ReadonlyMap<string, Buffer>): Record<string, string> {
  return Object.fromEntries(
    [...files]
      .filter(([file]) => file.startsWith("brand/"))
      .map(([file, bytes]) => [
        file,
        `data:${logoContentType(file) ?? "application/octet-stream"};base64,${bytes.toString("base64")}`,
      ]),
  );
}

/**
 * Version `seq` of the design system `system` as the viewer draws it: what
 * its stored texts compile to over the DMS default, its document when the
 * builder reads its layout, and its logos as data URLs. Nothing is written to
 * the project: the version compiles in memory. `not_found` without that
 * version; `invalid_config` when it does not compile now.
 */
export async function designVersionAnswer(
  projectRoot: string,
  system: DesignSystemName,
  seq: number,
): Promise<OpResult<DesignVersionAnswer>> {
  const current = await keepDesign(projectRoot, system);
  const read = await readDesignVersion(projectRoot, system, seq);
  if (!read) return notFound(`${system}/${seq}`);
  const { layout, outputs } = await engine();
  const texts = layoutTexts(read.files, layout.LAYOUT_FILES);
  const preview = outputs.previewTexts(texts);
  if (!preview.ok) return preview;
  const document = layout.readDocument({
    directory: designSystemDirectory(system, projectRoot),
    texts,
    refused: undefined,
    version: layout.designVersion(texts),
  });
  const { version } = read;
  return {
    ok: true,
    data: {
      seq: version.seq,
      at: version.at,
      by: version.by,
      summary: version.summary,
      ...(version.parent !== undefined && { parent: version.parent }),
      current: current.seq,
      preview: preview.data,
      ...(document.kind === "document" && { document: document.document }),
      logos: logosOf(read.files),
    },
    changes: [],
  };
}

/**
 * Writes the folder of the design system `system` back to hold exactly the
 * files of version `seq`, after keeping the files it holds now as a version
 * by `disk` when they changed, and records the restore as a version of its
 * own by `you`, made from `seq`. `not_found` without that version;
 * `invalid_config` when its files do not compile over the DMS default now,
 * checked before anything is written. Restoring the newest version writes
 * nothing and answers its number.
 */
export function restoreDesignVersion(
  projectRoot: string,
  system: DesignSystemName,
  seq: number,
): Promise<OpResult<{ seq: number }>> {
  return locked(projectRoot, system, async (directory) => {
    const target = await readFilesIn(directory, seq);
    if (!target) return notFound(`${system}/${seq}`);
    const { layout, outputs, files, batch } = await engine();
    const compiled = outputs.previewTexts(
      layoutTexts(target.files, layout.LAYOUT_FILES),
    );
    if (!compiled.ok) return compiled;
    const newest = await keepIn(projectRoot, system, directory);
    if (
      newest.seq === seq ||
      isDeepStrictEqual(newest.spec, target.version.spec)
    ) {
      return { ok: true, data: { seq: newest.seq }, changes: [] };
    }
    const folder = designSystemDirectory(system, projectRoot);
    const staged = new batch.FileBatch();
    files.stageMirror(staged, folder, target.files);
    const changes = staged.flush();
    files.removeEmptyFolders(folder);
    if (system !== DEFAULT_DESIGN_SYSTEM) {
      await mkdir(folder, { recursive: true });
    }
    const restored = await recordFiles(
      directory,
      await currentFiles(projectRoot, system),
      {
        by: "you",
        sealed: true,
        summary: `Restored version ${seq}`,
        parent: seq,
      },
    );
    return {
      ok: true,
      data: { seq: (restored ?? newest).seq },
      changes,
    };
  });
}

/**
 * The design system a mockup draws with: the one its spec's `design` names
 * when the project lists it, else the platform system.
 */
export function mockupDesignSystem(
  projectRoot: string,
  spec: JsonObject,
): DesignSystemName {
  const named = designSystemNameSchema.safeParse(spec.design);
  const systems = listDesignSystems(projectRoot);
  const found = named.success
    ? systems.find((system) => system.name === named.data)
    : undefined;
  return (
    found?.name ??
    systems.find((system) => system.platform)?.name ??
    DEFAULT_DESIGN_SYSTEM
  );
}

/**
 * A reader of design uses for one request: it answers each with whether it is
 * still its system's newest version and whether the system is the platform's,
 * reading each system's newest number once and recording nothing.
 */
export function designUseReader(
  projectRoot: string,
): (use: DesignUse) => Promise<MockupDesignState> {
  const systems = listDesignSystems(projectRoot);
  const newest = new Map<string, Promise<number | undefined>>();
  return async (use) => {
    const read =
      newest.get(use.system) ??
      newestVersionIn(designHistoryDirectory(projectRoot, use.system));
    newest.set(use.system, read);
    return {
      ...use,
      current: (await read) === use.seq,
      platform:
        systems.find(({ name }) => name === use.system)?.platform ?? false,
    };
  };
}

/**
 * Runs the recording of a design write that must never fail the write it
 * follows: a history that cannot be written logs a warning and the write
 * stands.
 */
export async function keepingDesignHistory(
  system: DesignSystemName,
  record: () => Promise<void>,
): Promise<void> {
  try {
    await record();
  } catch (error) {
    Logging.Warn(
      `[DMS] design system "${system}": its history could not be kept`,
      error,
    );
  }
}

/**
 * Runs `run`, a write to the design system `system`, and once it landed
 * records it as {@link recordDesignWrite} does, with the files it replaced,
 * read before it ran. A refused write records nothing. The history's lock is
 * not held while `run` writes, and a history that cannot be kept logs a
 * warning: the write stands.
 */
export async function writeWithHistory<Result>(
  projectRoot: string,
  system: DesignSystemName,
  write: DesignWrite,
  run: () => Promise<OpResult<Result>>,
): Promise<OpResult<Result>> {
  let before: ReadonlyMap<string, Buffer> | undefined;
  await keepingDesignHistory(system, async () => {
    before = await currentFiles(projectRoot, system);
  });
  const written = await run();
  if (written.ok) {
    await keepingDesignHistory(system, () =>
      recordDesignWrite(projectRoot, system, write, before),
    );
  }
  return written;
}

/** The history operations of the project `projectRoot` answers, read at each call. */
export function designHistoryOperations(
  projectRoot: () => string,
): DesignHistoryOperations {
  return {
    system(name) {
      const parsed = designSystemNameSchema.safeParse(name);
      const found = parsed.success
        ? listDesignSystems(projectRoot()).find(
            (system) => system.name === parsed.data,
          )
        : undefined;
      return found && { name: found.name, platform: found.platform };
    },
    write: (system, write, run) =>
      writeWithHistory(projectRoot(), system, write, run),
    list: (system) => listDesignVersions(projectRoot(), system),
    read: (system, seq) => designVersionAnswer(projectRoot(), system, seq),
    restore: (system, seq) => restoreDesignVersion(projectRoot(), system, seq),
  };
}
