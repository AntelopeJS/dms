import { isDeepStrictEqual } from "node:util";
import { describeChange } from "./history-changes";
import {
  foldsInto,
  type MockupVersion,
  type MockupVersionSummary,
  type RecordOptions,
} from "./history";
import { withHistory } from "./history-legacy";
import {
  type Content,
  contentOf,
  freshId,
  type History,
  historyDirectory,
  loadHistory,
  shownParentNumber,
  stampOfVersion,
  type StoredVersion,
  storedContent,
  versionFolders,
  versionOf,
  writeVersion,
} from "./history-lineage";
import { type MockupVersionSending, sendingsOf } from "./history-sent";
import type { JsonObject } from "./json";
import type { MockupName } from "./model";

/** A version as the list shows it, with each time it was sent to a customer. */
export interface MockupHistoryEntry extends MockupVersionSummary {
  sent?: MockupVersionSending[];
}

/** The stored version that shows the number `seq` in `history`. */
function shownAs(history: History, seq: number): StoredVersion | undefined {
  const id = history.idOf.get(seq);
  return id === undefined ? undefined : history.versions.get(id);
}

/**
 * The versions of `name` as a list shows them, newest first: each with the
 * number it shows, the version it was made from, and each time it was sent
 * to a customer.
 */
export function listVersions(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupHistoryEntry[]> {
  return withHistory(mockupsDir, name, async (history) => {
    const sendings = await sendingsOf(history);
    return history.shown
      .map(({ version, number }): MockupHistoryEntry => {
        const { at, by, summary, phrases, pages, design } = version;
        const parent = shownParentNumber(history, version);
        const sent = sendings.get(version.id);
        return {
          seq: number,
          at,
          by,
          summary,
          ...(phrases && { phrases }),
          ...(pages && { pages }),
          ...(parent !== undefined && { parent }),
          ...(design && { design }),
          ...(sent && { sent }),
        };
      })
      .reverse();
  });
}

/** Version `seq` of `name`, its content rebuilt, or undefined when none shows that number. */
export function readVersion(
  mockupsDir: string,
  name: MockupName,
  seq: number,
): Promise<MockupVersion | undefined> {
  return withHistory(mockupsDir, name, (history) => {
    const version = shownAs(history, seq);
    const content = version && contentOf(history, version.id);
    return content && versionOf(history, version, content);
  });
}

/** A version of a mockup, by the id of its file. */
export interface IdentifiedVersion {
  id: number;
  version: MockupVersion;
}

function identified(history: History): IdentifiedVersion[] {
  return history.shown.flatMap(({ version }) => {
    const content = contentOf(history, version.id);
    return content
      ? [{ id: version.id, version: versionOf(history, version, content) }]
      : [];
  });
}

/** The versions of `name` the history shows, oldest first, each with the id of its file and its content rebuilt; one that does not rebuild is left out. */
export function readIdentifiedVersions(
  mockupsDir: string,
  name: MockupName,
): Promise<IdentifiedVersion[]> {
  return withHistory(mockupsDir, name, identified);
}

/**
 * The versions of `name` as {@link readIdentifiedVersions} reads them, of
 * the mockup's own `history/` folder alone: no version kept outside the
 * mockup is moved into it, so the read writes no file, as on a staging.
 */
export async function readDeployedVersions(
  mockupsDir: string,
  name: MockupName,
): Promise<IdentifiedVersion[]> {
  return identified(await loadHistory(historyDirectory(mockupsDir, name)));
}

/** The versions of `name` the history shows, oldest first, each with its content rebuilt; one that does not rebuild is left out. */
export async function readVersions(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupVersion[]> {
  return (await readIdentifiedVersions(mockupsDir, name)).map(
    ({ version }) => version,
  );
}

/**
 * What tells version `seq` of `name` apart from any other state of it, or
 * undefined when none shows that number: the version it is, and the files
 * its content is rebuilt from.
 */
export function versionStamp(
  mockupsDir: string,
  name: MockupName,
  seq: number,
): Promise<string | undefined> {
  return withHistory(mockupsDir, name, (history) => {
    const version = shownAs(history, seq);
    return version && stampOfVersion(history, version.id);
  });
}

/** The versions of `name` by id, as a note stores the version it was pinned on, and the newest one. */
export interface VersionIds {
  newest?: number;
  /** The number each version shows, by id. */
  numberOf: ReadonlyMap<number, number>;
  /** The id of each version moved from the history kept outside the mockup, by the number a note pinned before the move names. */
  legacyIds: ReadonlyMap<number, number>;
}

/** The ids of the versions of `name`: a note pins the newest one, and is served with the number it shows. */
export function versionIds(
  mockupsDir: string,
  name: MockupName,
): Promise<VersionIds> {
  return withHistory(mockupsDir, name, (history) => {
    const newest = history.shown.at(-1)?.version.id;
    return {
      ...(newest !== undefined && { newest }),
      numberOf: history.numberOf,
      legacyIds: history.legacyIds,
    };
  });
}

/** The spec of the newest version of `name`, or undefined when it has none or it does not rebuild. */
export function newestSpec(
  mockupsDir: string,
  name: MockupName,
): Promise<JsonObject | undefined> {
  return withHistory(mockupsDir, name, (history) => {
    const head = history.shown.at(-1);
    return head && contentOf(history, head.version.id)?.spec;
  });
}

/** What tells the newest version of `name` apart from any other state of it, or undefined when it has none. */
export function newestStamp(
  mockupsDir: string,
  name: MockupName,
): Promise<string | undefined> {
  return withHistory(mockupsDir, name, (history) => {
    const head = history.shown.at(-1);
    return head && stampOfVersion(history, head.version.id);
  });
}

/**
 * The newest version of `history`, when a write at `at` by `options` folds
 * into it: as {@link foldsInto} says, and never when a later file is there
 * that does not read, or that another branch brought, or when it was sent
 * to a customer, which keeps it as it was sent.
 */
function foldedInto(
  history: History,
  options: RecordOptions,
  at: Date,
  sendings: ReadonlyMap<number, unknown>,
): StoredVersion | undefined {
  const head = history.shown.at(-1)?.version;
  return head &&
    head.id === Math.max(...history.taken) &&
    !sendings.has(head.id) &&
    foldsInto(head, options, at)
    ? head
    : undefined;
}

/** The version a write is made from: the one a folded version was made from, the one a restore names, else the newest. */
function madeFrom(
  history: History,
  options: RecordOptions,
  folded: StoredVersion | undefined,
): number | undefined {
  if (folded) return folded.parent;
  const named =
    options.parent === undefined ? undefined : history.idOf.get(options.parent);
  return named ?? history.shown.at(-1)?.version.id;
}

/** What a write is recorded against: its time, the version it folds into, and the newest version with its content. */
interface RecordedFrom {
  at: Date;
  folded: StoredVersion | undefined;
  head: { id: number; content: Content | undefined } | undefined;
}

/** `content` written as a version by `options`: the folded one rewritten, or a new one past the highest number. */
async function recordContent(
  history: History,
  content: Content,
  options: RecordOptions,
  { at, folded, head }: RecordedFrom,
): Promise<{ id: number; version: MockupVersion }> {
  const parent = madeFrom(history, options, folded);
  const base =
    parent === undefined
      ? undefined
      : parent === head?.id
        ? head.content
        : contentOf(history, parent);
  const earlier = folded ? base : head?.content;
  const design = await options.design?.();
  const version: StoredVersion = {
    id: folded ? folded.id : freshId(history.taken, at),
    number: folded ? folded.number : history.highest + 1,
    at: at.toISOString(),
    by: options.by,
    ...describeChange(options, earlier?.spec, content.spec),
    ...(options.sealed && { sealed: true }),
    ...(options.group !== undefined && { group: options.group }),
    ...storedContent(
      content,
      parent !== undefined && base ? { id: parent, content: base } : undefined,
    ),
    ...(design && { design }),
  };
  const written = await writeVersion(history.folder, version, content);
  return { id: version.id, version: versionOf(written, version, content) };
}

/**
 * Records `spec` as the newest version of `name`, a patch of the version it
 * is made from. Writes by one author within the coalescing window of the
 * newest version, or of the same write group, replace it, as
 * {@link foldedInto} says, so a page by page build is one version, but
 * never a version sent to a customer. A spec equal to the newest version
 * records nothing. Every version is kept. A new
 * version shows the number past the highest, and its file is named by the
 * time it was written, so versions two branches add never share a file.
 * Callers hold the spec lock of `name`.
 */
export async function recordVersion(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
  options: RecordOptions,
): Promise<MockupVersion | undefined> {
  const recorded = await withHistory(mockupsDir, name, async (history) => {
    const newest = history.shown.at(-1)?.version;
    const head = newest && {
      id: newest.id,
      content: contentOf(history, newest.id),
    };
    let write = options;
    if (head && isDeepStrictEqual(head.content?.spec, spec)) {
      if (!options.drawingChanged) return undefined;
      const design = await options.design?.();
      if (
        isDeepStrictEqual(head.content?.uses, options.uses) &&
        isDeepStrictEqual(newest.design, design)
      ) {
        return undefined;
      }
      write = { ...options, design: () => Promise.resolve(design) };
    }
    const at = write.at ?? new Date();
    const content = { spec, ...(write.uses && { uses: write.uses }) };
    const folded = foldedInto(history, write, at, await sendingsOf(history));
    return recordContent(history, content, write, { at, folded, head });
  });
  if (!recorded) return undefined;
  tellWritten(mockupsDir, name, recorded.id);
  return recorded.version;
}

/** What is told that the version `id` of the mockup `name` of `mockupsDir` was written, or rewritten. */
type VersionListener = (
  mockupsDir: string,
  name: MockupName,
  id: number,
) => void;

const versionListeners = new Set<VersionListener>();

/** Tells `listener` of each version written from now on, until the function it answers is called. */
export function onVersionWritten(listener: VersionListener): () => void {
  versionListeners.add(listener);
  return () => versionListeners.delete(listener);
}

function tellWritten(mockupsDir: string, name: MockupName, id: number): void {
  for (const listener of versionListeners) listener(mockupsDir, name, id);
}

/**
 * Takes the change of a spec that kept its content (ids stamped, a build
 * recorded) into the newest version, when that version held the spec as it
 * was: the stamp is the same state, not a new one. A version sent to a
 * customer keeps what it was sent with, and the next write records the
 * change as a version of its own.
 */
export async function amendNewest(
  mockupsDir: string,
  name: MockupName,
  before: JsonObject,
  after: JsonObject,
): Promise<void> {
  const amended = await withHistory(mockupsDir, name, async (history) => {
    const head = history.shown.at(-1)?.version;
    const content = head && contentOf(history, head.id);
    if (!head || !content || !isDeepStrictEqual(content.spec, before)) {
      return undefined;
    }
    if ((await sendingsOf(history)).has(head.id)) return undefined;
    const base =
      head.parent === undefined ? undefined : contentOf(history, head.parent);
    if (head.parent !== undefined && !base) return undefined;
    const changed: Content = { ...content, spec: after };
    const { parent, spec: _spec, uses: _uses, patch: _patch, ...meta } = head;
    const from =
      parent !== undefined && base ? { id: parent, content: base } : undefined;
    await writeVersion(
      history.folder,
      { ...meta, ...storedContent(changed, from) },
      changed,
    );
    return head.id;
  });
  if (amended !== undefined) tellWritten(mockupsDir, name, amended);
}

/** How a deletion of one version ended: it is gone, it is the current one, or there is none with that number. */
export type VersionDeletion = "deleted" | "current" | "missing";

/**
 * Deletes version `seq` of `name` from the list. The newest version is the
 * mockup as it is and stays; the others keep their numbers. Its file stays,
 * marked deleted, as later versions, on this branch or another, are patches
 * of it. Callers hold the spec lock of `name`.
 */
export function deleteVersion(
  mockupsDir: string,
  name: MockupName,
  seq: number,
): Promise<VersionDeletion> {
  return withHistory(mockupsDir, name, async (history) => {
    const version = shownAs(history, seq);
    if (!version) return "missing";
    if (history.shown.at(-1)?.version.id === version.id) return "current";
    await versionFolders.write(history.folder, { ...version, deleted: true });
    return "deleted";
  });
}
