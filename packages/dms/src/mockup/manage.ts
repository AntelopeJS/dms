import { randomBytes } from "node:crypto";
import { cp, lstat, realpath, rename, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { queued } from "../utils";
import { removeLegacyHistory, renameLegacyHistory } from "./history";
import { forgetHistory } from "./history-legacy";
import { HISTORY_FOLDER } from "./history-lineage";
import { QUESTIONS_FOLDER } from "./questions-file";
import {
  ANNOTATIONS_FILE,
  BUILD_FILE,
  EXPORT_PDF_FILE,
  isNothingThere,
  mockupDirectory,
  parseFsError,
  SPEC_FILE,
} from "./files";
import { type MockupName, parseMockupName } from "./model";
import {
  parseSpecObject,
  readSpecFile,
  specFileText,
  specTooLarge,
  startHistory,
  withSpecLock,
} from "./source";

const JSON_INDENT = 2;
const COPY_SUFFIX = "-copy";
const MAX_COPY_ATTEMPTS = 100;
const MAX_NAME_LENGTH = 64;
const TEMPORARY_SUFFIX = ".tmp";
const EXISTING_DIRECTORY_CODES: readonly string[] = ["EEXIST", "ENOTEMPTY"];

/** Why a rename, a duplicate or a delete changed nothing. */
export type ManageRefusal =
  | { kind: "no_mockup" }
  | { kind: "exists" }
  | { kind: "unwritable"; reason: string };

/** What a rename, a duplicate or a delete answers. */
export type ManageResult<Done = object> =
  | ({ kind: "done" } & Done)
  | ManageRefusal;

/** The mockup a rename or a duplicate leaves, by its name. */
export interface MockupNamed {
  name: MockupName;
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (isNothingThere(parseFsError(error))) return false;
    throw error;
  }
}

/**
 * Renames mockup `name`: its title when `change.title` is given, then its
 * folder when `change.name` is given. The new name is a valid
 * {@link MockupName}, which no other directory of `mockupsDir` has. Renames
 * and duplicates of one `mockupsDir` run one at a time, so of two that want
 * one name the second finds it taken.
 */
export function renameMockup(
  mockupsDir: string,
  name: MockupName,
  change: { name?: MockupName; title?: string },
): Promise<ManageResult<MockupNamed>> {
  return queued(resolve(mockupsDir), () =>
    renameLocked(mockupsDir, name, change),
  );
}

function renameLocked(
  mockupsDir: string,
  name: MockupName,
  change: { name?: MockupName; title?: string },
): Promise<ManageResult<MockupNamed>> {
  return withSpecLock(mockupsDir, name, async (_write, _stamp, set) => {
    const read = await readSpecFile(mockupsDir, name);
    if (read.kind === "missing") return { kind: "no_mockup" };
    if (change.title !== undefined) {
      if (read.kind === "refused") {
        return { kind: "unwritable", reason: read.reason };
      }
      if (!parseSpecObject(read.text)) {
        return {
          kind: "unwritable",
          reason: `mockups/${name}/${SPEC_FILE} holds no JSON object, so its title cannot be written`,
        };
      }
    }
    const target = change.name ?? name;
    if (
      target !== name &&
      (await exists(mockupDirectory(mockupsDir, target)))
    ) {
      return { kind: "exists" };
    }
    if (change.title !== undefined && read.kind === "text") {
      await set(read.text, [{ path: "", key: "title", value: change.title }]);
    }
    if (target !== name) {
      await rename(
        mockupDirectory(mockupsDir, name),
        mockupDirectory(mockupsDir, target),
      );
      forgetHistory(mockupsDir, name);
      forgetHistory(mockupsDir, target);
      await renameLegacyHistory(mockupsDir, name, target);
    }
    return { kind: "done", name: target };
  });
}

/**
 * Deletes the folder of mockup `name`: its spec, its comments, whatever else
 * it holds. The spec is never read, so one that does not read is deleted too.
 */
export function deleteMockup(
  mockupsDir: string,
  name: MockupName,
): Promise<ManageResult> {
  return withSpecLock(mockupsDir, name, async () => {
    if (!(await exists(join(mockupDirectory(mockupsDir, name), SPEC_FILE)))) {
      return { kind: "no_mockup" };
    }
    await rm(mockupDirectory(mockupsDir, name), {
      recursive: true,
      force: true,
    });
    forgetHistory(mockupsDir, name);
    await removeLegacyHistory(mockupsDir, name);
    return { kind: "done" };
  });
}

/** The first `<name>-copy`, `<name>-copy-2`… no directory of `mockupsDir` has. */
async function freeCopyName(
  mockupsDir: string,
  name: MockupName,
): Promise<MockupName | undefined> {
  for (let attempt = 1; attempt <= MAX_COPY_ATTEMPTS; attempt++) {
    const suffix = attempt === 1 ? COPY_SUFFIX : `${COPY_SUFFIX}-${attempt}`;
    const candidate = parseMockupName(
      `${name.slice(0, MAX_NAME_LENGTH - suffix.length)}${suffix}`,
    );
    if (candidate && !(await exists(mockupDirectory(mockupsDir, candidate)))) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * The spec of a copy: the same pages, no longer built. The pages it built
 * belong to the mockup it was copied from, so the copy starts as a draft.
 * A spec past {@link specTooLarge} answers why instead.
 */
function copiedSpecText(
  text: string,
): { kind: "text"; text: string } | { kind: "too_large"; reason: string } {
  const spec = parseSpecObject(text);
  if (!spec) return { kind: "text", text };
  const unbuilt = Object.fromEntries(
    Object.entries(spec).filter(([key]) => key !== "built"),
  );
  const tooLarge = specTooLarge(JSON.stringify(unbuilt));
  if (tooLarge) return { kind: "too_large", reason: tooLarge };
  if (!Object.hasOwn(spec, "built")) return { kind: "text", text };
  return {
    kind: "text",
    text: specFileText(
      unbuilt,
      `${JSON.stringify(unbuilt, null, JSON_INDENT)}\n`,
    ),
  };
}

type DuplicateResult = ManageResult<MockupNamed> | { kind: "no_free_name" };

/**
 * Copies mockup `name` as `target`, or as the first free `<name>-copy` when
 * `target` is not given. The copy has the files of the original but its
 * comments, its build and its exported PDF, and starts as a draft with no
 * history. It is a folder and a spec of its own even when the original's are
 * links.
 */
export function duplicateMockup(
  mockupsDir: string,
  name: MockupName,
  target?: MockupName,
): Promise<DuplicateResult> {
  return queued(resolve(mockupsDir), () =>
    copyMockup(mockupsDir, name, target),
  );
}

async function copyMockup(
  mockupsDir: string,
  name: MockupName,
  target: MockupName | undefined,
): Promise<DuplicateResult> {
  const read = await readSpecFile(mockupsDir, name);
  if (read.kind === "missing") return { kind: "no_mockup" };
  if (read.kind === "refused")
    return { kind: "unwritable", reason: read.reason };
  const copied = copiedSpecText(read.text);
  if (copied.kind === "too_large")
    return { kind: "unwritable", reason: copied.reason };
  const copy = target ?? (await freeCopyName(mockupsDir, name));
  if (!copy) return { kind: "no_free_name" };
  const destination = mockupDirectory(mockupsDir, copy);
  if (await exists(destination)) return { kind: "exists" };
  const staging = join(
    mockupsDir,
    `.copy-${randomBytes(6).toString("hex")}${TEMPORARY_SUFFIX}`,
  );
  try {
    const original = await realpath(mockupDirectory(mockupsDir, name));
    await cp(original, staging, {
      recursive: true,
      filter: (source) =>
        ![
          SPEC_FILE,
          ANNOTATIONS_FILE,
          BUILD_FILE,
          EXPORT_PDF_FILE,
          HISTORY_FOLDER,
          QUESTIONS_FOLDER,
        ].some((file) => source === join(original, file)),
    });
    await writeFile(join(staging, SPEC_FILE), copied.text, "utf8");
    await rename(staging, destination);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    if (EXISTING_DIRECTORY_CODES.includes(parseFsError(error).code ?? "")) {
      return { kind: "exists" };
    }
    throw error;
  }
  await startHistory(mockupsDir, copy);
  return { kind: "done", name: copy };
}
