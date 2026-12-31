import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Logging } from "@antelopejs/interface-core/logging";
import type { IdStamp } from "./anchor";
import { compileSpecWithModules } from "./compile-modules";
import { parseSpec } from "./parse-spec";
import { queued, type RegularFileRead, readRegularFile } from "../utils";
import { keepDefinitions } from "./composition-history";
import { keepDesign } from "./design-history";
import {
  listDesignSystems,
  mockupDesignSystem,
} from "../implementations/dms-builder/engine/design-systems";
import {
  type CompositionDefinitions,
  type DefinitionRead,
  readDefinitions,
} from "../utils/named-compositions";
import {
  mockupDirectory,
  projectRootOf,
  SPEC_FILE,
  writeAtomically,
} from "./files";
import {
  amendNewest,
  type DesignUse,
  historyDirectory,
  type MockupVersion,
  newestVersion,
  readNewestVersionIn,
  type RecordOptions,
  recordVersion,
  removeHistory,
  versionStamp,
} from "./history";
import { keepingHistory } from "./keeping-history";
import type {
  Json,
  JsonObject,
  MockupIssue,
  MockupWarning,
  MockupName,
  MockupSpec,
} from "./model";
import {
  isJsonObject,
  isPlainJson,
  jsonObjectSchema,
  specValueAt,
} from "./model";
import { userText } from "./warning-text";

const JSON_INDENT = 2;
const FIRST_INDENT = /^[ \t]+(?=\S)/m;
const TAB = "\t";
const LEADING_TABS = /^\t+/gm;
const LF = "\n";
const CRLF = "\r\n";
const DIGEST_LENGTH = 16;

/** Names one content of `spec.json`: equal digests, equal files. */
export type SpecDigest = string;

/** `spec.json` as written, and the digest of its text. */
export interface SpecSource {
  /** Undefined when the file holds no JSON object, or does not read. */
  spec: JsonObject | undefined;
  digest: SpecDigest;
}

/**
 * What a write answers: the issues that refused it, or the new digest, and
 * either way the warnings of a spec that compiled: what it likely does not
 * show as meant, which never refuses a write.
 */
export type SpecWriteResult =
  | { ok: true; digest: SpecDigest; warnings: MockupWarning[] }
  | { ok: false; errors: MockupIssue[]; warnings: MockupWarning[] };

/** The digest of `text`, the content of a `spec.json`. */
export function digestOf(text: string): SpecDigest {
  return createHash("sha256")
    .update(text)
    .digest("hex")
    .slice(0, DIGEST_LENGTH);
}

/** The JSON object `text` holds, or undefined when it holds none. */
export function parseSpecObject(text: string): JsonObject | undefined {
  try {
    const value: unknown = JSON.parse(text);
    if (isPlainJson(value)) return isJsonObject(value) ? value : undefined;
    const parsed = jsonObjectSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The largest spec written, in bytes of its JSON without indentation or line
 * breaks: room for one app whose spaces each held a mockup of their own.
 */
export const MAX_SPEC_BYTES = 16 * 1024 * 1024;

/**
 * The largest `spec.json` read, in bytes: twice {@link MAX_SPEC_BYTES}, room
 * for the indented layout of a spec that passes it. A layout past it is
 * written as compact JSON, see {@link specFileText}.
 */
export const MAX_SPEC_FILE_BYTES = 2 * MAX_SPEC_BYTES;

/** Why a spec whose compact JSON is `json` is not written, when that is larger than {@link MAX_SPEC_BYTES}. */
export function specTooLarge(json: string): string | undefined {
  const bytes = Buffer.byteLength(json, "utf8");
  return bytes > MAX_SPEC_BYTES
    ? `spec.json would be ${bytes} bytes, more than the ${MAX_SPEC_BYTES} bytes a spec can hold, indentation aside: move rows out of the fixtures or split the mockup`
    : undefined;
}

/**
 * What `spec.json` holds for `spec` laid out as `text`: `text`, or the compact
 * JSON of `spec` when `text` passes {@link MAX_SPEC_FILE_BYTES}, so a spec
 * that {@link specTooLarge} accepts always reads back.
 */
export function specFileText(spec: Json | MockupSpec, text: string): string {
  return Buffer.byteLength(text, "utf8") > MAX_SPEC_FILE_BYTES
    ? `${JSON.stringify(spec)}${LF}`
    : text;
}

/**
 * `spec.json` of mockup `name` as {@link readRegularFile} reads it: a regular
 * file of at most {@link MAX_SPEC_FILE_BYTES} that lies, once links resolve, under
 * `mockups/` or under the mockup's own folder, wherever that folder leads.
 * A refusal names the file and why.
 */
export async function readSpecFile(
  mockupsDir: string,
  name: MockupName,
): Promise<RegularFileRead> {
  const folder = mockupDirectory(mockupsDir, name);
  const read = await readRegularFile(
    join(folder, SPEC_FILE),
    [mockupsDir, folder],
    MAX_SPEC_FILE_BYTES,
  );
  return read.kind === "refused"
    ? { kind: "refused", reason: `mockups/${name}/${SPEC_FILE} ${read.reason}` }
    : read;
}

/** The issue of a spec that {@link readSpecFile} refuses, on the whole file: `reason` says why. */
export function unreadableIssue(reason: string): MockupIssue {
  return {
    path: "",
    message: reason,
    ...userText("The spec does not read", "Fix spec.json"),
  };
}

/**
 * The text of `spec.json`, or undefined when the mockup has none. A spec
 * that {@link readSpecFile} refuses throws why, and is never read.
 */
export async function readSpecText(
  mockupsDir: string,
  name: MockupName,
): Promise<string | undefined> {
  const read = await readSpecFile(mockupsDir, name);
  if (read.kind === "missing") return undefined;
  if (read.kind === "refused") throw new Error(read.reason);
  return read.text;
}

/**
 * `spec.json` as written, or undefined when the mockup has none. A spec that
 * does not read answers no spec and a digest of why, so a write can replace it.
 */
export async function readSpecSource(
  mockupsDir: string,
  name: MockupName,
): Promise<SpecSource | undefined> {
  const read = await readSpecFile(mockupsDir, name);
  if (read.kind === "missing") return undefined;
  if (read.kind === "refused") {
    return { spec: undefined, digest: digestOf(read.reason) };
  }
  return { spec: parseSpecObject(read.text), digest: digestOf(read.text) };
}

/**
 * Who a write is for the mockup's history: its author, and optionally the
 * summary that replaces the automatic one.
 */
export type SpecWriteMeta = Pick<
  RecordOptions,
  "by" | "summary" | "phrases" | "sealed" | "group" | "parent"
>;

/**
 * Writes `spec` as {@link writeSpec} does, inside {@link withSpecLock}. A
 * write that lands is recorded in the mockup's history as `meta` says.
 */
export type SpecWriter = (
  spec: Json | MockupSpec,
  meta: SpecWriteMeta,
) => Promise<SpecWriteResult>;

/**
 * Writes `text`, the `spec.json` read inside {@link withSpecLock}, with each
 * stamp's id added as the last key of the node its pointer names. The file
 * keeps its layout: one line when it was one line, else the indentation of
 * its first indented line; CRLF line endings when it had any; a final line
 * ending when it had one. A layout past {@link MAX_SPEC_FILE_BYTES} is written
 * as compact JSON instead, see {@link specFileText}. Everything else is written as `JSON.stringify`
 * writes the parsed file: keys keep their order, except that keys which are
 * whole numbers, such as `"2024"`, move first in their object, and spacing
 * within a line, number spellings and string escapes take its form. It does
 * not compile the spec: a stamp cannot add an issue, so a spec that has
 * issues still takes one.
 */
export type SpecStamper = (
  text: string,
  stamps: readonly IdStamp[],
) => Promise<void>;

/** A value to write into `spec.json`: member `key` of the object at JSON pointer `path`. */
interface SpecValue {
  path: string;
  key: string;
  value: Json;
}

/**
 * Writes `text`, the `spec.json` read inside {@link withSpecLock}, with each
 * value set at its place, laid out as a {@link SpecStamper} writes. A new
 * member goes last in its object; an existing one keeps its place. It does
 * not compile the spec.
 */
export type SpecSetter = (
  text: string,
  values: readonly SpecValue[],
) => Promise<void>;

/**
 * Runs `run` once every earlier call for the same mockup has settled, so a
 * read of `spec.json` and the write based on it cannot interleave with
 * another writer of this process. `run` receives the writers to use: calling
 * {@link writeSpec} from inside would wait on itself.
 */
export function withSpecLock<Result>(
  mockupsDir: string,
  name: MockupName,
  run: (
    write: SpecWriter,
    stamp: SpecStamper,
    set: SpecSetter,
  ) => Promise<Result>,
): Promise<Result> {
  const set = setNow(mockupsDir, name);
  return queued(resolve(mockupDirectory(mockupsDir, name)), () =>
    run(
      writeNow(mockupsDir, name),
      (text, stamps) =>
        set(
          text,
          stamps.map(({ path, id }) => ({ path, key: "id", value: id })),
        ),
      set,
    ),
  );
}

/** Writes `spec`, whose compact JSON is `json`, laid out as `text` when that reads back, and answers the digest of what was written. */
async function persist(
  mockupsDir: string,
  name: MockupName,
  spec: Json | MockupSpec,
  text: string,
  json: string,
): Promise<SpecDigest> {
  const tooLarge = specTooLarge(json);
  if (tooLarge) throw new Error(`mockups/${name}/${SPEC_FILE}: ${tooLarge}`);
  const written = specFileText(spec, text);
  const directory = mockupDirectory(mockupsDir, name);
  await mkdir(directory, { recursive: true });
  await writeAtomically(join(directory, SPEC_FILE), written);
  return digestOf(written);
}

/** `spec` as JSON text laid out as `text` is: see {@link SpecStamper}. */
function laidOutAs(text: string, spec: Json): string {
  const body = text.trimEnd();
  const indent = body.includes(LF)
    ? (FIRST_INDENT.exec(body)?.[0] ?? " ".repeat(JSON_INDENT))
    : undefined;
  const eol = text.includes(CRLF) ? CRLF : LF;
  const json = (
    indent === undefined
      ? JSON.stringify(spec)
      : JSON.stringify(spec, null, TAB).replaceAll(LEADING_TABS, (tabs) =>
          indent.repeat(tabs.length),
        )
  ).replaceAll(LF, eol);
  return text.endsWith(LF) ? `${json}${eol}` : json;
}

/** The named compositions of the project `mockupsDir` belongs to, as they are now. */
export function projectDefinitions(
  mockupsDir: string,
): Promise<Map<string, DefinitionRead>> {
  return readDefinitions(projectRootOf(mockupsDir));
}

/** The files of a project a compile reads beside the spec. */
interface ProjectCompile {
  root: string;
  definitions: Map<string, DefinitionRead>;
}

/** What a compile of a mockup of `mockupsDir` reads of its project: the project's root, and its named compositions as they are now. */
export async function projectCompile(
  mockupsDir: string,
): Promise<ProjectCompile> {
  return {
    root: projectRootOf(mockupsDir),
    definitions: await projectDefinitions(mockupsDir),
  };
}

/** Names what a compile against `project` reads of its files: equal digests, equal compiles of one spec. */
export function projectDigestOf({ root, definitions }: ProjectCompile): string {
  return digestOf(
    JSON.stringify([
      [...definitions].sort(([left], [right]) => left.localeCompare(right)),
      listDesignSystems(root).map(({ name }) => name),
    ]),
  );
}

/** The named compositions a spec was compiled against, and those it uses. */
interface CompiledUses {
  definitions: CompositionDefinitions;
  used: readonly string[];
}

/**
 * The design version `spec` is drawn with now, kept in its system's history,
 * or undefined when it cannot be kept: a mockup's version records without
 * one.
 */
async function designUseOf(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
): Promise<DesignUse | undefined> {
  const root = projectRootOf(mockupsDir);
  try {
    return await keepDesign(root, mockupDesignSystem(root, spec));
  } catch (error) {
    Logging.Warn(
      `[DMS] mockup "${name}": its design version could not be kept`,
      error,
    );
    return undefined;
  }
}

/** Whether `spec` is the newest version of `name` already, which a record would leave as it is. */
async function isNewestSpec(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
): Promise<boolean> {
  const newest = await readNewestVersionIn(historyDirectory(mockupsDir, name));
  return newest !== undefined && isDeepStrictEqual(newest.spec, spec);
}

/**
 * For each mockup's history, the digest of a spec text its newest version
 * holds, and the stamp that version's file had when it was found to: while
 * the file keeps that stamp, the text needs no read of the version.
 */
const newestTexts = new Map<string, { stamp: string; digest: SpecDigest }>();

/** The stamp of the file of the newest version of `name`, or undefined when it has none. */
async function newestStamp(
  mockupsDir: string,
  name: MockupName,
): Promise<string | undefined> {
  const seq = await newestVersion(mockupsDir, name);
  return seq === undefined ? undefined : versionStamp(mockupsDir, name, seq);
}

/** Notes that the newest version of `name`, whose file has `stamp`, holds the spec text of `digest`. Callers hold the spec lock of `name`. */
function noteNewestText(
  mockupsDir: string,
  name: MockupName,
  stamp: string | undefined,
  digest: SpecDigest,
): void {
  if (stamp !== undefined) {
    newestTexts.set(historyDirectory(mockupsDir, name), { stamp, digest });
  }
}

/**
 * Records `spec` as {@link recordVersion} does, with a copy of each named
 * composition of `used` as `definitions` hold it, each kept in its own
 * history, and the design version it is drawn with.
 */
async function recordWithUses(
  mockupsDir: string,
  name: MockupName,
  spec: JsonObject,
  options: RecordOptions,
  { definitions, used }: CompiledUses,
): Promise<MockupVersion | undefined> {
  const uses = await keepDefinitions(
    projectRootOf(mockupsDir),
    used,
    definitions,
  );
  return recordVersion(mockupsDir, name, spec, {
    ...options,
    ...(Object.keys(uses).length > 0 && { uses }),
    design: () => designUseOf(mockupsDir, name, spec),
  });
}

/**
 * Records the text of `spec.json` as a version by `disk` when it is a valid
 * spec that differs from the newest version: a change made outside the
 * viewer and the AI tools. A file that is not valid is left out, as a write
 * of it would be refused.
 */
export async function recordDiskText(
  mockupsDir: string,
  name: MockupName,
  text: string,
  at?: Date,
): Promise<MockupVersion | undefined> {
  const digest = digestOf(text);
  const stamp = await newestStamp(mockupsDir, name);
  const noted = newestTexts.get(historyDirectory(mockupsDir, name));
  if (
    stamp !== undefined &&
    noted?.stamp === stamp &&
    noted.digest === digest
  ) {
    return undefined;
  }
  const spec = parseSpecObject(text);
  if (!spec) return undefined;
  if (await isNewestSpec(mockupsDir, name, spec)) {
    noteNewestText(mockupsDir, name, stamp, digest);
    return undefined;
  }
  const read = parseSpec(text);
  if (!read.ok) return undefined;
  const project = await projectCompile(mockupsDir);
  const { issues, uses } = await compileSpecWithModules(
    name,
    read.spec,
    project,
  );
  if (issues.length) return undefined;
  return recordWithUses(
    mockupsDir,
    name,
    spec,
    { by: "disk", at },
    { definitions: project.definitions, used: uses },
  );
}

/** A spec a write accepts, with what its version records of its compile. */
interface AcceptedSpec {
  ok: true;
  warnings: MockupWarning[];
  compiled: CompiledUses;
  /** The spec's compact JSON. */
  json: string;
}

/** Checks `spec` as a write of it does, and writes nothing: what refuses it, or what its compile read. */
export async function checkSpec(
  mockupsDir: string,
  name: MockupName,
  spec: Json | MockupSpec,
): Promise<AcceptedSpec | Extract<SpecWriteResult, { ok: false }>> {
  const json = JSON.stringify(spec);
  const read = parseSpec(json);
  const project = await projectCompile(mockupsDir);
  const { issues, warnings, uses } = read.ok
    ? await compileSpecWithModules(name, read.spec, project)
    : { issues: read.issues, warnings: [], uses: [] };
  if (issues.length) {
    return {
      ok: false,
      errors: issues,
      warnings,
    };
  }
  const tooLarge = specTooLarge(json);
  if (tooLarge) {
    return {
      ok: false,
      errors: [
        {
          path: "",
          message: tooLarge,
          ...userText("The spec is too large", "Remove content from it"),
        },
      ],
      warnings,
    };
  }
  return {
    ok: true,
    warnings,
    compiled: { definitions: project.definitions, used: uses },
    json,
  };
}

function writeNow(mockupsDir: string, name: MockupName): SpecWriter {
  return async (spec, meta) => {
    const checked = await checkSpec(mockupsDir, name, spec);
    if (!checked.ok) return checked;
    const { warnings, compiled, json } = checked;
    const previous = await readSpecFile(mockupsDir, name);
    if (previous.kind === "text") {
      await keepingHistory(`mockup "${name}"`, () =>
        recordDiskText(mockupsDir, name, previous.text),
      );
    }
    const text = `${JSON.stringify(spec, null, JSON_INDENT)}${LF}`;
    const digest = await persist(mockupsDir, name, spec, text, json);
    await keepingHistory(`mockup "${name}"`, async () => {
      await recordWithUses(
        mockupsDir,
        name,
        jsonObjectSchema.parse(JSON.parse(json)),
        meta,
        compiled,
      );
      noteNewestText(
        mockupsDir,
        name,
        await newestStamp(mockupsDir, name),
        digest,
      );
    });
    return { ok: true, digest, warnings };
  };
}

function setNow(mockupsDir: string, name: MockupName): SpecSetter {
  return async (text, values) => {
    const spec = jsonObjectSchema.parse(JSON.parse(text));
    const before = structuredClone(spec);
    for (const { path, key, value } of values) {
      const object = specValueAt(spec, path);
      if (!isJsonObject(object)) {
        throw new Error(`${path} names no node of mockups/${name}/spec.json`);
      }
      object[key] = value;
    }
    await persist(
      mockupsDir,
      name,
      spec,
      laidOutAs(text, spec),
      JSON.stringify(spec),
    );
    await keepingHistory(`mockup "${name}"`, () =>
      amendNewest(mockupsDir, name, before, spec),
    );
  };
}

/**
 * Deletes the versions kept under `name`, which was just given to a new
 * mockup: they are those of a mockup whose folder was removed by hand.
 */
export function startHistory(
  mockupsDir: string,
  name: MockupName,
): Promise<void> {
  return withSpecLock(mockupsDir, name, () =>
    keepingHistory(`mockup "${name}"`, () => removeHistory(mockupsDir, name)),
  );
}

/**
 * Checks `spec` as the watcher does (`parseSpec` on its JSON text, then
 * `compileSpecWithModules`) and writes `mockups/<name>/spec.json` only when nothing is
 * wrong. A refused spec leaves the file as it was. A spec written is recorded
 * in the mockup's history as `meta` says. Writes to one mockup run one after
 * the other.
 */
export function writeSpec(
  mockupsDir: string,
  name: MockupName,
  spec: Json | MockupSpec,
  meta: SpecWriteMeta,
): Promise<SpecWriteResult> {
  return withSpecLock(mockupsDir, name, (write) => write(spec, meta));
}
