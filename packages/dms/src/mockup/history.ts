import { mkdir, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { MISSING_FILE, parseFsError, writeAtomically } from "./files";
import type { JsonObject, MockupName } from "./model";
import { jsonObjectSchema } from "./model";
import {
  BACKEND_PHRASES,
  type DescribedSummary,
  joinSummaries,
  type SummaryPhrase,
  summaryPhrasesSchema,
} from "./summary-phrases";

/** Who wrote a version: the AI's tools, the viewer, or a change picked up from the file. */
export const MOCKUP_AUTHORS = ["ai", "you", "disk"] as const;
export type MockupAuthor = (typeof MOCKUP_AUTHORS)[number];

/** How many versions of one mockup are kept; older ones are pruned. */
export const HISTORY_LIMIT = 50;

/** Writes by one author closer together than this share one version. */
export const COALESCE_WINDOW_MS = 2 * 60 * 1000;

/**
 * The id an AI write may carry so its version folds with the writes of the
 * same id alone, such as every write of one assistant reply: 1 to 128
 * letters, digits, `_` and `-`.
 */
export const mockupWriteGroupSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,128}$/)
  .brand<"MockupWriteGroup">();
export type MockupWriteGroup = z.infer<typeof mockupWriteGroupSchema>;

/** How long a caller-supplied summary may be. */
export const MAX_SUMMARY_LENGTH = 200;

const usedDefinitionSchema = z.object({
  seq: z.number().int().positive(),
  definition: jsonObjectSchema,
});

/**
 * The named compositions a version used, by name: the number of the
 * definition's version, and a copy of it, so the version reads as it drew
 * once that definition changed and its old versions were pruned.
 */
export type CompositionUses = Record<
  string,
  z.infer<typeof usedDefinitionSchema>
>;

const designUseSchema = z.object({
  system: z.string(),
  seq: z.number().int().positive(),
});

/** The design version a mockup version was made with: the system that drew it, and its version of that system. */
export type DesignUse = z.infer<typeof designUseSchema>;

const pageCountsSchema = z.object({
  added: z.number().int().nonnegative(),
  changed: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
});

/** How many pages a version added, changed and removed against the version before it. */
export type MockupPageCounts = z.infer<typeof pageCountsSchema>;

const versionSchema = z.object({
  seq: z.number().int().positive(),
  at: z.string(),
  by: z.enum(MOCKUP_AUTHORS),
  summary: z.string(),
  /** The summary as phrases a viewer words in its own language; absent from an older version, and from a write with a free-text summary. */
  phrases: summaryPhrasesSchema.optional().catch(undefined),
  /** Absent from a version recorded before counts were kept, and from a mockup's first one. */
  pages: pageCountsSchema.optional().catch(undefined),
  /** A sealed version never takes a later write in: a restore stays what it says. */
  sealed: z.boolean().optional(),
  /** The write group of the AI writes folded into it; a version without one folds by time. */
  group: mockupWriteGroupSchema.optional().catch(undefined),
  /**
   * The number of the version this one was made from, when that is not the
   * one just before it: a restore is made from the version it restores. A
   * version without one is made from the version just before it.
   */
  parent: z.number().int().positive().optional().catch(undefined),
  spec: jsonObjectSchema,
  uses: z.record(z.string(), usedDefinitionSchema).optional().catch(undefined),
  /** Absent from a version recorded before design versions were kept. */
  design: designUseSchema.optional().catch(undefined),
});

/** One recorded state of a mockup's spec. */
export type MockupVersion = z.infer<typeof versionSchema>;

/** A version as the list shows it, without its spec. */
export interface MockupVersionSummary {
  seq: number;
  at: string;
  by: MockupAuthor;
  summary: string;
  /** The summary as phrases a viewer words in its own language, when the version has them; `summary` is their English. */
  phrases?: SummaryPhrase[];
  pages?: MockupPageCounts;
  /** The version it was made from; absent for the oldest version kept. */
  parent?: number;
  /** The design version it was made with, for a version of a mockup that recorded one. */
  design?: DesignUse;
}

/** What a write says about itself, so its version can be told apart. */
export interface RecordOptions {
  by: MockupAuthor;
  /** Replaces the automatic summary. */
  summary?: string;
  /** The phrases of `summary`; a summary without any is free text. Ignored without `summary`. */
  phrases?: SummaryPhrase[];
  /** Whether the version stays alone: it joins no earlier one, and no later write joins it. */
  sealed?: boolean;
  /** When the write happened; now by default. */
  at?: Date;
  /** The write group of an AI write: it folds with the writes of this group alone. */
  group?: MockupWriteGroup;
  /** The named compositions the spec uses, as they are now. */
  uses?: CompositionUses;
  /** The design version the spec is drawn with now, read only when the write records a version. */
  design?: () => Promise<DesignUse | undefined>;
  /** The version the write is made from, when it is not the newest one: a restore names the version it restores. */
  parent?: number;
}

const VERSION_FILE = /^(\d+)\.json$/;

/**
 * Where the versions of `name` live: `.antelope/mockup-history/<name>` next
 * to the `mockups/` directory, so they stay out of the project's git tree.
 */
export function historyDirectory(mockupsDir: string, name: MockupName): string {
  return join(dirname(mockupsDir), ".antelope", "mockup-history", name);
}

function versionPath(directory: string, seq: number): string {
  return join(directory, `${seq}.json`);
}

interface PageEntry {
  id: string;
  name: string;
  page: unknown;
}

function pagesOf(spec: JsonObject): PageEntry[] {
  const { pages } = spec;
  if (!Array.isArray(pages)) return [];
  return pages.flatMap((page) => {
    const parsed = z
      .object({ id: z.string(), title: z.string().optional() })
      .passthrough()
      .safeParse(page);
    if (!parsed.success) return [];
    return [
      {
        id: parsed.data.id,
        name: parsed.data.title?.trim() || parsed.data.id,
        page,
      },
    ];
  });
}

function withoutPages(spec: JsonObject): JsonObject {
  const { pages: _pages, ...rest } = spec;
  return rest;
}

interface PageChanges {
  before: PageEntry[];
  after: PageEntry[];
  added: PageEntry[];
  changed: PageEntry[];
  removed: PageEntry[];
}

/** The pages `next` adds, changes and removes against `previous`; a page is the same page by its id. */
function diffPages(previous: JsonObject, next: JsonObject): PageChanges {
  const after = pagesOf(next);
  const before = pagesOf(previous);
  const beforeById = new Map(before.map((entry) => [entry.id, entry]));
  const afterIds = new Set(after.map((entry) => entry.id));
  const added = after.filter((entry) => !beforeById.has(entry.id));
  const removed = before.filter((entry) => !afterIds.has(entry.id));
  const changed = after.filter((entry) => {
    const earlier = beforeById.get(entry.id);
    return earlier && !isDeepStrictEqual(earlier.page, entry.page);
  });
  return { before, after, added, changed, removed };
}

/**
 * How many pages `next` adds, changes and removes against `previous`, or
 * undefined for a mockup's first version, which the summary already counts.
 */
export function countPageChanges(
  previous: JsonObject | undefined,
  next: JsonObject,
): MockupPageCounts | undefined {
  return previous && countsOf(diffPages(previous, next));
}

function countsOf({ added, changed, removed }: PageChanges): MockupPageCounts {
  return {
    added: added.length,
    changed: changed.length,
    removed: removed.length,
  };
}

/**
 * What changed from `previous` to `next`, at page level: "Added Orders,
 * Customers · Changed Overview · Removed Coupons", with the phrases the text
 * says. A page is the same page by its id. The first version of a mockup says
 * how many pages it was created with.
 */
export function summarizeChange(
  previous: JsonObject | undefined,
  next: JsonObject,
): DescribedSummary {
  return previous
    ? summaryOfChanges(previous, next, diffPages(previous, next))
    : BACKEND_PHRASES.created(pagesOf(next).length);
}

function summaryOfChanges(
  previous: JsonObject,
  next: JsonObject,
  { before, after, added, changed, removed }: PageChanges,
): DescribedSummary {
  const parts = joinSummaries([
    BACKEND_PHRASES.pagesAdded(added.map((entry) => entry.name)),
    BACKEND_PHRASES.pagesChanged(changed.map((entry) => entry.name)),
    BACKEND_PHRASES.pagesRemoved(removed.map((entry) => entry.name)),
  ]);
  if (parts.phrases.length) return parts;
  if (!isDeepStrictEqual(withoutPages(previous), withoutPages(next))) {
    return BACKEND_PHRASES.settings();
  }
  const order = (entries: PageEntry[]) => entries.map((entry) => entry.id);
  return isDeepStrictEqual(order(before), order(after))
    ? BACKEND_PHRASES.unchanged()
    : BACKEND_PHRASES.reordered();
}

async function versionSeqs(directory: string): Promise<number[]> {
  let files: string[];
  try {
    files = await readdir(directory);
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return [];
    throw error;
  }
  return files
    .flatMap((file) => {
      const match = VERSION_FILE.exec(file);
      return match ? [Number(match[1])] : [];
    })
    .sort((left, right) => left - right);
}

/** The version `seq` kept in `directory`, or undefined when there is none with that number. */
export async function readVersionIn(
  directory: string,
  seq: number | undefined,
): Promise<MockupVersion | undefined> {
  if (seq === undefined) return undefined;
  try {
    const text = await readFile(versionPath(directory, seq), "utf8");
    const parsed = versionSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return undefined;
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/** The versions kept in `directory`, oldest first; a file that does not read is skipped. */
export async function readVersionsIn(
  directory: string,
): Promise<MockupVersion[]> {
  const versions = await Promise.all(
    (await versionSeqs(directory)).map((seq) => readVersionIn(directory, seq)),
  );
  return versions.flatMap((version) => version ?? []);
}

/** The versions of `name`, oldest first; a file that does not read is skipped. */
export function readVersions(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupVersion[]> {
  return readVersionsIn(historyDirectory(mockupsDir, name));
}

/** One version of `name`, or undefined when there is none with that number. */
export function readVersion(
  mockupsDir: string,
  name: MockupName,
  seq: number,
): Promise<MockupVersion | undefined> {
  return readVersionIn(historyDirectory(mockupsDir, name), seq);
}

/**
 * What tells the file of version `seq` of `name` apart from any other write
 * of it, or undefined when there is none: every write replaces the file.
 */
export async function versionStamp(
  mockupsDir: string,
  name: MockupName,
  seq: number,
): Promise<string | undefined> {
  try {
    const { ino, mtimeMs, size } = await stat(
      versionPath(historyDirectory(mockupsDir, name), seq),
    );
    return `${ino}:${mtimeMs}:${size}`;
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return undefined;
    throw error;
  }
}

/** The number of the newest version kept in `directory`, or undefined when it has none. */
export async function newestVersionIn(
  directory: string,
): Promise<number | undefined> {
  return (await versionSeqs(directory)).at(-1);
}

/** The newest version kept in `directory`, or undefined when it has none or does not read. */
export async function readNewestVersionIn(
  directory: string,
): Promise<MockupVersion | undefined> {
  return readVersionIn(directory, await newestVersionIn(directory));
}

/** The number of the newest version of `name`, or undefined when it has none. */
export function newestVersion(
  mockupsDir: string,
  name: MockupName,
): Promise<number | undefined> {
  return newestVersionIn(historyDirectory(mockupsDir, name));
}

/**
 * The version each of `versions`, oldest first, was made from: the one it
 * names when that is still kept and older, else the one just before it.
 */
function resolveParents(
  versions: readonly MockupVersion[],
): Map<number, number | undefined> {
  const kept = new Set(versions.map(({ seq }) => seq));
  return new Map(
    versions.map(({ seq, parent }, index) => [
      seq,
      parent !== undefined && parent < seq && kept.has(parent)
        ? parent
        : versions[index - 1]?.seq,
    ]),
  );
}

/** The versions kept in `directory` as a list shows them, newest first. */
export async function listVersionsIn(
  directory: string,
): Promise<MockupVersionSummary[]> {
  const versions = await readVersionsIn(directory);
  const parents = resolveParents(versions);
  return versions
    .map(({ seq, at, by, summary, phrases, pages, design }) => {
      const parent = parents.get(seq);
      return {
        seq,
        at,
        by,
        summary,
        ...(phrases && { phrases }),
        ...(pages && { pages }),
        ...(parent !== undefined && { parent }),
        ...(design && { design }),
      };
    })
    .reverse();
}

/** The versions of `name` as a list shows them, newest first. */
export function listVersions(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupVersionSummary[]> {
  return listVersionsIn(historyDirectory(mockupsDir, name));
}

/** How a deletion of one version ended: it is gone, it is the current one, or there is none with that number. */
export type VersionDeletion = "deleted" | "current" | "missing";

/**
 * Deletes version `seq` of `name`. The newest version is the mockup as it is
 * and stays; the others keep their numbers. A version made from the deleted
 * one is made from the version the deleted one was made from. Callers hold
 * the spec lock of `name`.
 */
export async function deleteVersion(
  mockupsDir: string,
  name: MockupName,
  seq: number,
): Promise<VersionDeletion> {
  const directory = historyDirectory(mockupsDir, name);
  const seqs = await versionSeqs(directory);
  if (!seqs.includes(seq)) return "missing";
  if (seqs.at(-1) === seq) return "current";
  const versions = await readVersions(mockupsDir, name);
  const parents = resolveParents(versions);
  const inherited = parents.get(seq);
  await Promise.all(
    versions
      .filter((version) => parents.get(version.seq) === seq)
      .map((child) =>
        writeAtomically(
          versionPath(directory, child.seq),
          JSON.stringify({ ...child, parent: inherited }),
        ),
      ),
  );
  await rm(versionPath(directory, seq), { force: true });
  return "deleted";
}

function joins(head: MockupVersion, options: RecordOptions, at: Date): boolean {
  if (head.sealed || options.sealed || head.by !== options.by) return false;
  if (head.group !== undefined || options.group !== undefined) {
    return head.group === options.group;
  }
  const elapsed = at.getTime() - Date.parse(head.at);
  return elapsed >= 0 && elapsed < COALESCE_WINDOW_MS;
}

/**
 * Records `spec` as the newest version of `name`, and prunes what passes
 * {@link HISTORY_LIMIT}. Writes by one author within
 * {@link COALESCE_WINDOW_MS} of the newest version replace it, so a page by
 * page build is one version. A write with a group replaces the newest version
 * when that version has the same group, however long ago, and never one with
 * another group or none. A spec equal to the newest version records nothing.
 * The number follows the highest on disk, read or not.
 * Callers hold the spec lock of `name`.
 */
export function recordVersion(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
  options: RecordOptions,
): Promise<MockupVersion | undefined> {
  return recordIn(historyDirectory(mockupsDir, name), spec, options);
}

/**
 * What a version of `next` says of its change from `previous`, the version it
 * is made from: the summary and phrases the write gave, else those of its
 * change, then how many pages it adds, changes and removes.
 */
function changeOf(
  options: RecordOptions,
  previous: JsonObject | undefined,
  next: JsonObject,
): Pick<MockupVersion, "summary" | "phrases" | "pages"> {
  const changes = previous && diffPages(previous, next);
  const { summary, phrases } =
    options.summary !== undefined
      ? { summary: options.summary, phrases: options.phrases }
      : previous && changes
        ? summaryOfChanges(previous, next, changes)
        : BACKEND_PHRASES.created(pagesOf(next).length);
  return {
    summary,
    ...(phrases && { phrases }),
    ...(changes && { pages: countsOf(changes) }),
  };
}

/**
 * Records `spec` as the newest version kept in `directory`, as
 * {@link recordVersion} does. Callers hold the lock of what `directory` keeps.
 */
export async function recordIn(
  directory: string,
  spec: JsonObject,
  options: RecordOptions,
): Promise<MockupVersion | undefined> {
  const seqs = await versionSeqs(directory);
  const head = await readVersionIn(directory, seqs.at(-1));
  if (head && isDeepStrictEqual(head.spec, spec)) return undefined;
  const at = options.at ?? new Date();
  const joined = head && joins(head, options, at) ? head : undefined;
  const earlier = joined ? await readVersionIn(directory, seqs.at(-2)) : head;
  const seq = joined ? joined.seq : (seqs.at(-1) ?? 0) + 1;
  const parent = joined ? joined.parent : options.parent;
  const design = await options.design?.();
  const version: MockupVersion = {
    seq,
    at: at.toISOString(),
    by: options.by,
    ...changeOf(options, earlier?.spec, spec),
    ...(options.sealed && { sealed: true }),
    ...(options.group !== undefined && { group: options.group }),
    ...(parent !== undefined && { parent }),
    spec,
    ...(options.uses && { uses: options.uses }),
    ...(design && { design }),
  };
  await mkdir(directory, { recursive: true });
  await writeAtomically(versionPath(directory, seq), JSON.stringify(version));
  const kept = new Set([...seqs, seq]);
  const doomed = [...kept].sort((a, b) => a - b).slice(0, -HISTORY_LIMIT);
  await Promise.all(
    doomed.map((old) => rm(versionPath(directory, old), { force: true })),
  );
  return version;
}

/**
 * Takes the change of a spec that kept its content (ids stamped, a build
 * recorded) into the newest version, when that version held the spec as it
 * was: the stamp is the same state, not a new one.
 */
export async function amendNewest(
  mockupsDir: string,
  name: MockupName,
  before: JsonObject,
  after: JsonObject,
): Promise<void> {
  const directory = historyDirectory(mockupsDir, name);
  const head = await readNewestVersionIn(directory);
  if (!head || !isDeepStrictEqual(head.spec, before)) return;
  await writeAtomically(
    versionPath(directory, head.seq),
    JSON.stringify({ ...head, spec: after }),
  );
}

/** Moves the versions of `from` to `to`, as a renamed mockup keeps its history. */
export async function renameHistory(
  mockupsDir: string,
  from: MockupName,
  to: MockupName,
): Promise<void> {
  const source = historyDirectory(mockupsDir, from);
  const target = historyDirectory(mockupsDir, to);
  await rm(target, { recursive: true, force: true });
  try {
    await mkdir(dirname(target), { recursive: true });
    await rename(source, target);
  } catch (error) {
    if (parseFsError(error).code !== MISSING_FILE) throw error;
  }
}

/** Deletes the versions of `name`, as a deleted mockup leaves none behind. */
export async function removeHistory(
  mockupsDir: string,
  name: MockupName,
): Promise<void> {
  await rm(historyDirectory(mockupsDir, name), {
    recursive: true,
    force: true,
  });
}
