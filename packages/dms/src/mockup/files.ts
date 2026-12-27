import { randomBytes } from "node:crypto";
import { rename as fsRename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { resolveProjectPath } from "../config";
import type { MockupName } from "./model";

/** The spec of a mockup, in its directory. */
export const SPEC_FILE = "spec.json";

/** The annotations of a mockup, in its directory. */
export const ANNOTATIONS_FILE = "annotations.json";

/** The build of a mockup the Studio started, in its directory. */
export const BUILD_FILE = "build.json";

/** The PDF `mockup_export_pdf` prints a mockup to, beside its spec. */
export const EXPORT_PDF_FILE = "export.pdf";

/**
 * The base name of the images of a mockup's first page: `capture-light` and
 * `capture-dark` each take `.webp` or `.png`. The bare `capture.webp` and
 * `capture.png` of an earlier format are never listed and go with the next
 * write or delete.
 */
export const CAPTURE_BASENAME = "capture";

/** What each scheme's image of a mockup's first page shows, in its directory. */
export const CAPTURE_RECORD_FILE = "capture.json";

/** `mockups/` in the AntelopeJS project folder, where the dashboard reads it. */
export function defaultMockupsDir(): string {
  return join(resolveProjectPath(), "mockups");
}

/** The project a mockups directory belongs to: the directory that holds it. */
export function projectRootOf(mockupsDir: string): string {
  return dirname(mockupsDir);
}

/**
 * The directory of one mockup. A {@link MockupName} has no separator nor dot
 * segment, so the path never leaves `mockupsDir`.
 */
export function mockupDirectory(mockupsDir: string, name: MockupName): string {
  return join(mockupsDir, name);
}

const fsErrorSchema = z.object({ code: z.string().optional() }).catch({});

/** What a filesystem error says of itself. */
export type FsError = z.infer<typeof fsErrorSchema>;

/** The code a thrown filesystem error carries, if any. */
export function parseFsError(cause: unknown): FsError {
  return fsErrorSchema.parse(cause);
}

/** The code of an error saying the file does not exist. */
export const MISSING_FILE = "ENOENT";

/** The error codes of a path nothing is at: one that is absent, or that goes through a plain file. */
const NOTHING_THERE_CODES: ReadonlySet<string | undefined> = new Set([
  MISSING_FILE,
  "ENOTDIR",
]);

/** Whether an error says that nothing is at the path it was thrown for. */
export function isNothingThere({ code }: FsError): boolean {
  return NOTHING_THERE_CODES.has(code);
}

/** The codes Windows answers a rename with while another handle, a reader or a scanner, holds the target for a moment. */
const BUSY_CODES: ReadonlySet<string | undefined> = new Set([
  "EPERM",
  "EBUSY",
  "EACCES",
]);

/** How many times a busy rename is tried, and the wait before the next try grows by this many milliseconds each time. */
const RENAME_ATTEMPTS = 6;
const RENAME_BACKOFF_MS = 15;

/**
 * Renames `from` over `to`, trying again after a short wait when the target
 * is busy, as Windows answers while a reader still holds `to`. Any other
 * error, and a busy target that stays busy, rejects.
 */
export async function renameOverBusyTarget(
  from: string,
  to: string,
  rename: (from: string, to: string) => Promise<void> = fsRename,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (
        attempt === RENAME_ATTEMPTS ||
        !BUSY_CODES.has(parseFsError(error).code)
      ) {
        throw error;
      }
      await delay(attempt * RENAME_BACKOFF_MS);
    }
  }
}

/**
 * Replaces `path` with `content` at once: a reader sees the old file or the
 * new one, never half of it.
 */
export async function writeAtomically(
  path: string,
  content: string | Uint8Array,
): Promise<void> {
  const temporary = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(temporary, content);
    await renameOverBusyTarget(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
