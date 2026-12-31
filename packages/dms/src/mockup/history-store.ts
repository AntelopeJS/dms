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

/** The versions of `name` the history shows, oldest first, each with its content rebuilt; one that does not rebuild is left out. */
export function readVersions(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupVersion[]> {
  return withHistory(mockupsDir, name, (history) =>
    history.shown.flatMap(({ version }) => {
      const content = contentOf(history, version.id);
      return content ? [versionOf(history, version, content)] : [];
    }),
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
): Promise<MockupVersion> {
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
  return versionOf(written, version, content);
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
export function recordVersion(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
  options: RecordOptions,
): Promise<MockupVersion | undefined> {
  return withHistory(mockupsDir, name, async (history) => {
    const newest = history.shown.at(-1)?.version;
    const head = newest && {
      id: newest.id,
      content: contentOf(history, newest.id),
    };
    if (head && isDeepStrictEqual(head.content?.spec, spec)) return undefined;
    const at = options.at ?? new Date();
    const content = { spec, ...(options.uses && { uses: options.uses }) };
    const folded = foldedInto(history, options, at, await sendingsOf(history));
    return recordContent(history, content, options, { at, folded, head });
  });
}

/**
 * Takes the change of a spec that kept its content (ids stamped, a build
 * recorded) into the newest version, when that version held the spec as it
 * was: the stamp is the same state, not a new one. A version sent to a
 * customer keeps what it was sent with, and the next write records the
 * change as a version of its own.
 */
export function amendNewest(
  mockupsDir: string,
  name: MockupName,
  before: JsonObject,
  after: JsonObject,
): Promise<void> {
  return withHistory(mockupsDir, name, async (history) => {
    const head = history.shown.at(-1)?.version;
    const content = head && contentOf(history, head.id);
    if (!head || !content || !isDeepStrictEqual(content.spec, before)) return;
    if ((await sendingsOf(history)).has(head.id)) return;
    const base =
      head.parent === undefined ? undefined : contentOf(history, head.parent);
    if (head.parent !== undefined && !base) return;
    const amended: Content = { ...content, spec: after };
    const { parent, spec: _spec, uses: _uses, patch: _patch, ...meta } = head;
    const from =
      parent !== undefined && base ? { id: parent, content: base } : undefined;
    await writeVersion(
      history.folder,
      { ...meta, ...storedContent(amended, from) },
      amended,
    );
  });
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
