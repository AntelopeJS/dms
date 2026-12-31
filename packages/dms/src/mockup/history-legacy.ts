import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { mockupDirectory, writeAtomically } from "./files";
import { filesIn, forgetFolders, isIdFile, stampOf } from "./history-folder";
import {
  legacyHistoryDirectory,
  legacyMovedFile,
  readVersionIn,
  versionSeqsIn,
} from "./history";
import {
  type Content,
  documentOf,
  forgetContents,
  type History,
  HISTORY_FOLDER,
  historyDirectory,
  loadHistory,
  type StoredVersion,
  storedContent,
  versionFolders,
} from "./history-lineage";
import { patchInPlace } from "./json-patch";
import type { MockupName } from "./model";

/** Where a move of the legacy history of `name` writes its versions before they take the place of its history. */
function movingFolder(mockupsDir: string, name: MockupName): string {
  return join(mockupDirectory(mockupsDir, name), `.${HISTORY_FOLDER}-moving`);
}

/** A legacy version that reads: its number, and the number of the version it was made from. */
interface Listed {
  seq: number;
  parent?: number;
}

/**
 * The legacy versions of `legacy` that read, oldest first, each with the
 * version it was made from: the one it names when that is older and reads,
 * else the one just before it.
 */
async function listedLegacy(legacy: string): Promise<Listed[]> {
  const read: Array<{ seq: number; parent?: number }> = [];
  for (const seq of await versionSeqsIn(legacy)) {
    const version = await readVersionIn(legacy, seq);
    if (version) read.push({ seq, parent: version.parent });
  }
  const kept = new Set(read.map(({ seq }) => seq));
  return read.map(({ seq, parent }, index) => {
    const made =
      parent !== undefined && parent < seq && kept.has(parent)
        ? parent
        : read[index - 1]?.seq;
    return made === undefined ? { seq } : { seq, parent: made };
  });
}

/**
 * The legacy version `seq` of `legacy` as a version file made from `base`,
 * the version of id `parentId`, checked to rebuild from it. Its file is named
 * by the time it was written, past `after`, so the histories two people moved
 * on two branches never share a file; it keeps its number, and the number it
 * had there, which the notes pinned before the move name.
 */
async function movedVersion(
  legacy: string,
  { seq, parent }: Listed,
  base: { id: number; content: Content } | undefined,
  after: number,
): Promise<{ stored: StoredVersion; content: Content }> {
  const copy = await readVersionIn(legacy, seq);
  if (!copy) throw new Error(`version ${seq} of ${legacy} no longer reads`);
  if (parent !== undefined && !base) {
    throw new Error(`version ${parent} of ${legacy} is no longer held`);
  }
  const { seq: _seq, parent: _parent, spec, uses, ...meta } = copy;
  const content: Content = { spec, ...(uses && { uses }) };
  const from = parent === undefined ? undefined : base;
  const stored: StoredVersion = {
    ...meta,
    id: Math.max(Date.parse(meta.at) || 0, after + 1),
    number: seq,
    legacy: seq,
    ...storedContent(content, from),
  };
  if (from) {
    const rebuilt = patchInPlace(
      structuredClone(documentOf(from.content)),
      structuredClone(stored.patch ?? []),
    );
    if (
      !rebuilt.ok ||
      JSON.stringify(rebuilt.document) !== JSON.stringify(documentOf(content))
    ) {
      throw new Error(
        `version ${seq} of ${legacy} does not rebuild from its patch`,
      );
    }
  }
  return { stored, content };
}

/** Writes each of `listed` into `moving`, holding in memory only the contents a later version is made from. */
async function writeMoved(
  legacy: string,
  listed: readonly Listed[],
  moving: string,
): Promise<void> {
  const lastUse = new Map<number, number>();
  listed.forEach(({ parent }, index) => {
    if (parent !== undefined) lastUse.set(parent, index);
  });
  const held = new Map<number, { id: number; content: Content }>();
  let after = 0;
  for (const [index, entry] of listed.entries()) {
    const base =
      entry.parent === undefined ? undefined : held.get(entry.parent);
    const { stored, content } = await movedVersion(legacy, entry, base, after);
    await versionFolders.write(moving, stored);
    after = stored.id;
    held.set(entry.seq, { id: stored.id, content });
    for (const done of held.keys()) {
      if ((lastUse.get(done) ?? -1) <= index) held.delete(done);
    }
  }
}

/**
 * Moves the legacy history of `name`, a full copy of the spec per version
 * under `.antelope/mockup-history/<name>`, into the folder of its history:
 * each version under its own number, so a note pinned on one stays on it,
 * and as a patch of the version it was made from. Another process that
 * moved it first keeps its move. Each patch is applied and
 * compared with its legacy copy as it is written, and the new folder takes
 * its place once every version reads from it. The legacy folder is never
 * written: a file beside it records the move, so its versions move once and
 * a version deleted later never comes back from it, while a release before
 * the move still reads it. A mockup whose history holds versions already,
 * committed by a colleague, keeps them, and its legacy folder stays unread.
 */
async function moveLegacyHistory(
  mockupsDir: string,
  name: MockupName,
): Promise<void> {
  const legacy = legacyHistoryDirectory(mockupsDir, name);
  const moved = legacyMovedFile(mockupsDir, name);
  if ((await stampOf(moved)) !== undefined) return;
  if (!(await versionSeqsIn(legacy)).length) return;
  const folder = historyDirectory(mockupsDir, name);
  if ((await filesIn(folder)).some(isIdFile)) {
    Logging.Warn(
      `[DMS] mockup "${name}": ${folder} holds versions already, so the ones of ${legacy} stay there`,
    );
    return;
  }
  const listed = await listedLegacy(legacy);
  if (!listed.length) return;
  if ((await stampOf(mockupDirectory(mockupsDir, name))) === undefined) return;
  const moving = movingFolder(mockupsDir, name);
  await rm(moving, { recursive: true, force: true });
  await writeMoved(legacy, listed, moving);
  const read = await loadHistory(moving);
  forgetFolders(moving);
  forgetContents(moving);
  if (read.shown.length !== listed.length) {
    throw new Error(
      `${read.shown.length} of the ${listed.length} versions of ${legacy} read once moved`,
    );
  }
  if ((await filesIn(folder)).some(isIdFile)) {
    await rm(moving, { recursive: true, force: true });
    return;
  }
  await rm(folder, { recursive: true, force: true });
  await rename(moving, folder);
  await writeAtomically(
    moved,
    `${JSON.stringify({ movedAt: new Date().toISOString(), to: folder })}\n`,
  );
}

/** The move of the legacy history of each folder, run once per process. */
const movedOver = new Map<string, Promise<void>>();

/**
 * Runs `step` on the history of `name` once its legacy versions moved over,
 * as {@link moveLegacyHistory} does on the first read of it. A move that
 * fails is logged, leaves the legacy folder, and is tried again next time.
 */
export async function withHistory<Result>(
  mockupsDir: string,
  name: MockupName,
  step: (history: History) => Result | Promise<Result>,
): Promise<Result> {
  const folder = historyDirectory(mockupsDir, name);
  let moving = movedOver.get(folder);
  if (!moving) {
    moving = moveLegacyHistory(mockupsDir, name).catch((error: unknown) => {
      movedOver.delete(folder);
      Logging.Warn(
        `[DMS] mockup "${name}": its history could not be moved into ${folder}`,
        error,
      );
    });
    movedOver.set(folder, moving);
  }
  await moving;
  return step(await loadHistory(folder));
}

/** Forgets what was read of the history of `name`: its folder moved or was removed, and its legacy versions move over again. */
export function forgetHistory(mockupsDir: string, name: MockupName): void {
  const folder = historyDirectory(mockupsDir, name);
  movedOver.delete(folder);
  forgetFolders(folder);
  forgetContents(folder);
}
