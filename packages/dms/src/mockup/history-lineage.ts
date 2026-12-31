import { join } from "node:path";
import { z } from "zod";
import { Logging } from "@antelopejs/interface-core/logging";
import { mockupDirectory } from "./files";
import { diffJson } from "./history-diff";
import { HistoryFolders, isWithin } from "./history-folder";
import {
  compositionUsesSchema,
  type CompositionUses,
  type MockupVersion,
  versionMetaSchema,
} from "./history";
import {
  isJsonObject,
  isPlainJson,
  type Json,
  type JsonObject,
  jsonObjectSchema,
} from "./json";
import { patchInPlace, patchOperationSchema } from "./json-patch";
import type { MockupName } from "./model";

/** The folder of a mockup that keeps its versions, beside its spec, so they are committed with it. */
export const HISTORY_FOLDER = "history";

/** Where the versions of `name` live: `history/` in its folder, so they are committed with its spec. */
export function historyDirectory(mockupsDir: string, name: MockupName): string {
  return join(mockupDirectory(mockupsDir, name), HISTORY_FOLDER);
}

/** How many rebuilt versions stay in memory, the least recently read dropped first. */
const KEPT_CONTENTS = 16;

const idSchema = z.number().int().positive();

/**
 * One version file. The first version of a lineage holds the whole spec and
 * the uses; every other one names the version it was made from and holds the
 * patch that turns that version's content into its own. A deleted version
 * stays on disk, as a later version may be made from it.
 */
const storedSchema = versionMetaSchema
  .extend({
    /** The name of the file, unique across branches: the time it was first written, in milliseconds. */
    id: idSchema,
    /** The number the version shows, given when it was made; two branches may give the same one. */
    number: idSchema,
    parent: idSchema.optional(),
    /** The number it had in the history kept outside the mockup, for a version moved from there: a note pinned before the move names it. */
    legacy: idSchema.optional(),
    deleted: z.literal(true).optional(),
    spec: jsonObjectSchema.optional(),
    uses: compositionUsesSchema.optional(),
    patch: z.array(patchOperationSchema).optional(),
  })
  .refine(({ parent, spec, patch }) =>
    parent === undefined ? spec !== undefined : patch !== undefined,
  );
export type StoredVersion = z.infer<typeof storedSchema>;

/** The version files read of each history folder. */
export const versionFolders = new HistoryFolders(storedSchema);

/** What a version holds: its spec and the named compositions it used. */
export interface Content {
  spec: JsonObject;
  uses?: CompositionUses;
}

/** `content` as the JSON document a patch applies to. */
export function documentOf({ spec, uses }: Content): JsonObject {
  return uses ? { spec, uses } : { spec };
}

/** The content `document` holds, or undefined when it holds none. */
function contentIn(document: Json): Content | undefined {
  if (!isJsonObject(document) || !isJsonObject(document.spec)) return undefined;
  if (document.uses === undefined) return { spec: document.spec };
  const uses = compositionUsesSchema.safeParse(document.uses);
  return uses.success ? { spec: document.spec, uses: uses.data } : undefined;
}

/** A version the history shows: not deleted, its lineage read to its first version. */
export interface Shown {
  version: StoredVersion;
  /** The number it shows: its own, past the one before when two branches gave the same. */
  number: number;
}

/** The versions of one mockup as its folder holds them now. */
export interface History {
  folder: string;
  /** Every version file that reads, by id. */
  versions: ReadonlyMap<number, StoredVersion>;
  /** The stamp of each version file, by id: a version's content follows the stamps of its lineage. */
  stamps: ReadonlyMap<number, string>;
  /** Every id a file of the folder takes, read or not. */
  taken: ReadonlySet<number>;
  /** The versions shown, oldest first. */
  shown: readonly Shown[];
  /** The number each shown version shows, by id. */
  numberOf: ReadonlyMap<number, number>;
  /** The id of each shown version, by the number it shows. */
  idOf: ReadonlyMap<number, number>;
  /** The id of each version moved from the history kept outside the mockup, by the number it had there; the oldest when two were moved on two branches. */
  legacyIds: ReadonlyMap<number, number>;
  /** The highest number a version took or shows: the next one takes one more. */
  highest: number;
}

function compareVersions(left: StoredVersion, right: StoredVersion): number {
  return (
    left.number - right.number ||
    Date.parse(left.at) - Date.parse(right.at) ||
    left.id - right.id
  );
}

/** The ids of the versions whose lineage reads back to a first version; a lineage that loops or loses a file does not. */
function readableLineages(
  versions: ReadonlyMap<number, StoredVersion>,
): Set<number> {
  const readable = new Set<number>();
  const settled = new Set<number>();
  for (const start of versions.keys()) {
    const path: number[] = [];
    let id: number | undefined = start;
    let reads: boolean | undefined;
    while (reads === undefined) {
      if (id === undefined) reads = true;
      else if (settled.has(id)) reads = readable.has(id);
      else if (!versions.has(id) || path.includes(id)) reads = false;
      else {
        path.push(id);
        id = versions.get(id)?.parent;
      }
    }
    for (const visited of path) {
      settled.add(visited);
      if (reads) readable.add(visited);
    }
  }
  return readable;
}

/** The versions `folder` holds now, each file read again only when its stamp changed. */
export async function loadHistory(folder: string): Promise<History> {
  const versions = new Map<number, StoredVersion>();
  const stamps = new Map<number, string>();
  const files = await versionFolders.files(folder);
  for (const [id, { stamp, value }] of files) {
    stamps.set(id, stamp);
    if (value) versions.set(id, value);
  }
  const readable = readableLineages(versions);
  const shown: Shown[] = [];
  const legacyIds = new Map<number, number>();
  let highest = 0;
  for (const version of [...versions.values()].sort(compareVersions)) {
    const number = Math.max(version.number, highest + 1);
    highest = number;
    if (version.legacy !== undefined && !legacyIds.has(version.legacy)) {
      legacyIds.set(version.legacy, version.id);
    }
    if (version.deleted || !readable.has(version.id)) continue;
    shown.push({ version, number });
  }
  return {
    folder,
    versions,
    stamps,
    taken: new Set(files.keys()),
    shown,
    numberOf: new Map(shown.map(({ version, number }) => [version.id, number])),
    idOf: new Map(shown.map(({ version, number }) => [number, version.id])),
    legacyIds,
    highest,
  };
}

/** The versions from the first of the lineage of `id` down to it. */
function lineageOf(history: History, id: number): StoredVersion[] {
  const lineage: StoredVersion[] = [];
  let next: number | undefined = id;
  while (next !== undefined) {
    const version = history.versions.get(next);
    if (!version) throw new Error(`version ${next} is missing`);
    lineage.unshift(version);
    next = version.parent;
  }
  return lineage;
}

/** For each version of the lineage of `id`, what tells the files it is rebuilt from apart: the stamps down to it. */
function lineageStamps(history: History, id: number): string[] {
  const stamps: string[] = [];
  for (const version of lineageOf(history, id)) {
    const stamp = history.stamps.get(version.id) ?? "";
    stamps.push(`${stamps.at(-1) ?? ""}|${version.id}:${stamp}`);
  }
  return stamps;
}

/** What tells version `id` of `history` apart from any other state of it: the files its content is rebuilt from. */
export function stampOfVersion(history: History, id: number): string {
  return lineageStamps(history, id).at(-1) ?? "";
}

/** The content of recently rebuilt versions as JSON, by folder and id, with the stamps of the lineage it was rebuilt from. */
const contents = new Map<string, { lineage: string; json: string }>();

function contentKey(folder: string, id: number): string {
  return `${folder}\0${id}`;
}

function rememberContent(
  folder: string,
  id: number,
  lineage: string,
  json: string,
): void {
  const key = contentKey(folder, id);
  contents.delete(key);
  contents.set(key, { lineage, json });
  for (const old of [...contents.keys()].slice(0, -KEPT_CONTENTS)) {
    contents.delete(old);
  }
}

/** Forgets the rebuilt contents of the versions of `folder`. */
export function forgetContents(folder: string): void {
  for (const key of contents.keys()) {
    if (isWithin(key.slice(0, key.indexOf("\0")), folder)) contents.delete(key);
  }
}

/** The JSON `text` holds, or undefined when it is not plain JSON. */
function parsedJson(text: string): Json | undefined {
  const parsed: unknown = JSON.parse(text);
  return isPlainJson(parsed) ? parsed : undefined;
}

/** The nearest version of `lineage` rebuilt lately, by index, with its JSON, or undefined when none is. */
function nearestKept(
  folder: string,
  lineage: readonly StoredVersion[],
  stamps: readonly string[],
): { index: number; json: string } | undefined {
  for (let index = lineage.length - 1; index >= 0; index -= 1) {
    const kept = contents.get(contentKey(folder, lineage[index].id));
    if (kept?.lineage === stamps[index]) return { index, json: kept.json };
  }
  return undefined;
}

/**
 * What version `id` holds, rebuilt from the first version of its lineage, or
 * from the nearest version of it rebuilt lately, by applying each patch down
 * to it. Undefined when a patch does not apply.
 */
export function contentOf(history: History, id: number): Content | undefined {
  const lineage = lineageOf(history, id);
  const stamps = lineageStamps(history, id);
  const kept = nearestKept(history.folder, lineage, stamps);
  const last = lineage.length - 1;
  let document = kept ? parsedJson(kept.json) : documentOf(rootOf(lineage[0]));
  for (const version of lineage.slice((kept?.index ?? 0) + 1)) {
    if (document === undefined) return undefined;
    const patched = patchInPlace(
      document,
      structuredClone(version.patch ?? []),
    );
    if (!patched.ok) {
      Logging.Warn(
        `[DMS] ${history.folder}: version ${version.id} does not apply: ${patched.message}`,
      );
      return undefined;
    }
    document = patched.document;
  }
  if (document === undefined) return undefined;
  rememberContent(
    history.folder,
    id,
    stamps[last],
    kept?.index === last ? kept.json : JSON.stringify(document),
  );
  return contentIn(document);
}

/** The content a first version holds, as a copy a patch may change. */
function rootOf({ spec, uses }: StoredVersion): Content {
  return structuredClone({ spec: spec ?? {}, ...(uses && { uses }) });
}

/** An id no file of `taken` has, from `at` on. */
export function freshId(taken: ReadonlySet<number>, at: Date): number {
  let id = Math.max(at.getTime(), 1);
  while (taken.has(id)) id += 1;
  return id;
}

/** `content` as a version made from `parent`: a patch of the parent's content, or the whole content when it has no parent. */
export function storedContent(
  content: Content,
  parent: { id: number; content: Content } | undefined,
): Pick<StoredVersion, "parent" | "spec" | "uses" | "patch"> {
  if (!parent) {
    return { spec: content.spec, ...(content.uses && { uses: content.uses }) };
  }
  return {
    parent: parent.id,
    patch: diffJson(documentOf(parent.content), documentOf(content)),
  };
}

/** Writes `version`, whose content is `content`, and keeps that content as rebuilt. */
export async function writeVersion(
  folder: string,
  version: StoredVersion,
  content: Content,
): Promise<History> {
  await versionFolders.write(folder, version);
  const written = await loadHistory(folder);
  rememberContent(
    folder,
    version.id,
    stampOfVersion(written, version.id),
    JSON.stringify(documentOf(content)),
  );
  return written;
}

/** The nearest version of the lineage of `version` the history shows, before it. */
function shownParent(
  history: History,
  version: StoredVersion,
): number | undefined {
  let next = version.parent;
  while (next !== undefined && !history.numberOf.has(next)) {
    next = history.versions.get(next)?.parent;
  }
  return next;
}

/** The number the version `version` was made from shows, the nearest one the history shows. */
export function shownParentNumber(
  history: History,
  version: StoredVersion,
): number | undefined {
  const parent = shownParent(history, version);
  return parent === undefined ? undefined : history.numberOf.get(parent);
}

/** `version` as the history answers it: the number it shows, the one it was made from, and its content. */
export function versionOf(
  history: History,
  version: StoredVersion,
  content: Content,
): MockupVersion {
  const { at, by, summary, phrases, pages, sealed, group, design } = version;
  const parent = shownParentNumber(history, version);
  return {
    seq: history.numberOf.get(version.id) ?? version.number,
    at,
    by,
    summary,
    ...(phrases && { phrases }),
    ...(pages && { pages }),
    ...(sealed && { sealed }),
    ...(group !== undefined && { group }),
    ...(parent !== undefined && { parent }),
    spec: content.spec,
    ...(content.uses && { uses: content.uses }),
    ...(design && { design }),
  };
}
