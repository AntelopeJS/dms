import { mkdir, readdir, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { MISSING_FILE, parseFsError, writeAtomically } from "./files";
import type { JsonObject, MockupName } from "./model";
import { describeChange } from "./history-changes";
import { jsonObjectSchema } from "./model";
import { type SummaryPhrase, summaryPhrasesSchema } from "./summary-phrases";

/** Who wrote a version: the AI's tools, the viewer, or a change picked up from the file. */
export const MOCKUP_AUTHORS = ["ai", "you", "disk"] as const;
export type MockupAuthor = (typeof MOCKUP_AUTHORS)[number];

/** How many versions of one design system or named composition are kept; older ones are pruned. A mockup keeps every version. */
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

export const designUseSchema = z.object({
  system: z.string(),
  seq: z.number().int().positive(),
});

/** The design version a mockup version was made with: the system that drew it, and its version of that system. */
export type DesignUse = z.infer<typeof designUseSchema>;

export const pageCountsSchema = z.object({
  added: z.number().int().nonnegative(),
  changed: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
});

/** How many pages a version added, changed and removed against the version before it. */
export type MockupPageCounts = z.infer<typeof pageCountsSchema>;

/** The uses of a version, as {@link CompositionUses} holds them. */
export const compositionUsesSchema = z.record(z.string(), usedDefinitionSchema);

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
  uses: compositionUsesSchema.optional().catch(undefined),
  /** Absent from a version recorded before design versions were kept. */
  design: designUseSchema.optional().catch(undefined),
});

/** One recorded state of a mockup's spec. */
export type MockupVersion = z.infer<typeof versionSchema>;

/** What a version says of itself besides its number, the version it was made from and its content. */
export const versionMetaSchema = versionSchema.omit({
  seq: true,
  parent: true,
  spec: true,
  uses: true,
});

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
  /**
   * The spec stayed and what draws it changed: its design system or a named
   * composition it uses. The write records a version only when its design
   * version or its compositions are not those of the newest version.
   */
  drawingChanged?: boolean;
}

const VERSION_FILE = /^(\d+)\.json$/;

/**
 * Where the versions of `name` lived before they were kept with the mockup:
 * `.antelope/mockup-history/<name>` next to the `mockups/` directory, out of
 * the project's git tree, each a full copy of the spec.
 */
export function legacyHistoryDirectory(
  mockupsDir: string,
  name: MockupName,
): string {
  return join(dirname(mockupsDir), ".antelope", "mockup-history", name);
}

/**
 * The file beside the legacy history of `name` that says its versions moved
 * into the mockup's folder: they move once, and the legacy folder is left as
 * it was, so a release before the move still reads it.
 */
export function legacyMovedFile(mockupsDir: string, name: MockupName): string {
  return `${legacyHistoryDirectory(mockupsDir, name)}.moved`;
}

/** Moves `source` to `target`, replacing it; nothing when `source` is not there. */
async function moveOver(source: string, target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
  try {
    await mkdir(dirname(target), { recursive: true });
    await rename(source, target);
  } catch (error) {
    if (parseFsError(error).code !== MISSING_FILE) throw error;
  }
}

function versionPath(directory: string, seq: number): string {
  return join(directory, `${seq}.json`);
}

/** The numbers of the version files of `directory`, lowest first, read or not. */
export async function versionSeqsIn(directory: string): Promise<number[]> {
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
    (await versionSeqsIn(directory)).map((seq) =>
      readVersionIn(directory, seq),
    ),
  );
  return versions.flatMap((version) => version ?? []);
}

/** The number of the newest version kept in `directory`, or undefined when it has none. */
export async function newestVersionIn(
  directory: string,
): Promise<number | undefined> {
  return (await versionSeqsIn(directory)).at(-1);
}

/** The newest version kept in `directory`, or undefined when it has none or does not read. */
export async function readNewestVersionIn(
  directory: string,
): Promise<MockupVersion | undefined> {
  return readVersionIn(directory, await newestVersionIn(directory));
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

/** Whether a write by `options` at `at` folds into `head`, the newest version, instead of making one of its own. */
export function foldsInto(
  head: Pick<MockupVersion, "sealed" | "by" | "group" | "at">,
  options: RecordOptions,
  at: Date,
): boolean {
  if (head.sealed || options.sealed || head.by !== options.by) return false;
  if (head.group !== undefined || options.group !== undefined) {
    return head.group === options.group;
  }
  const elapsed = at.getTime() - Date.parse(head.at);
  return elapsed >= 0 && elapsed < COALESCE_WINDOW_MS;
}

/**
 * Records `spec` as the newest version kept in `directory`, a full copy of
 * it, and prunes what passes {@link HISTORY_LIMIT}. A write folds into the
 * newest version as {@link foldsInto} says, and a spec equal to the newest
 * version records nothing. The number follows the highest on disk, read or
 * not. Callers hold the lock of what `directory` keeps.
 */
export async function recordIn(
  directory: string,
  spec: JsonObject,
  options: RecordOptions,
): Promise<MockupVersion | undefined> {
  const seqs = await versionSeqsIn(directory);
  const head = await readVersionIn(directory, seqs.at(-1));
  if (head && isDeepStrictEqual(head.spec, spec)) return undefined;
  const at = options.at ?? new Date();
  const joined = head && foldsInto(head, options, at) ? head : undefined;
  const earlier = joined ? await readVersionIn(directory, seqs.at(-2)) : head;
  const seq = joined ? joined.seq : (seqs.at(-1) ?? 0) + 1;
  const parent = joined ? joined.parent : options.parent;
  const design = await options.design?.();
  const version: MockupVersion = {
    seq,
    at: at.toISOString(),
    by: options.by,
    ...describeChange(options, earlier?.spec, spec),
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

/** Moves the legacy versions of `from` to `to`, and the file that says they moved, as a renamed mockup keeps them. */
export async function renameLegacyHistory(
  mockupsDir: string,
  from: MockupName,
  to: MockupName,
): Promise<void> {
  await moveOver(
    legacyHistoryDirectory(mockupsDir, from),
    legacyHistoryDirectory(mockupsDir, to),
  );
  await moveOver(
    legacyMovedFile(mockupsDir, from),
    legacyMovedFile(mockupsDir, to),
  );
}

/** Deletes the legacy versions of `name`, as a deleted mockup leaves none behind and a new one starts with none. */
export async function removeLegacyHistory(
  mockupsDir: string,
  name: MockupName,
): Promise<void> {
  await rm(legacyHistoryDirectory(mockupsDir, name), {
    recursive: true,
    force: true,
  });
  await rm(legacyMovedFile(mockupsDir, name), { force: true });
}
