import { randomBytes } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { z } from "zod";
import type { MockupName } from "./model";

/** The spec of a mockup, in its directory. */
export const SPEC_FILE = "spec.json";

/** The annotations of a mockup, in its directory. */
export const ANNOTATIONS_FILE = "annotations.json";

/** The base name of the image of a mockup's first page, which `.webp` or `.png` follows. */
export const CAPTURE_BASENAME = "capture";

/** What the image of a mockup's first page shows, in its directory. */
export const CAPTURE_RECORD_FILE = "capture.json";

/** `mockups/` under the backend's working directory, the project root. */
export function defaultMockupsDir(): string {
  return join(process.cwd(), "mockups");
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

/**
 * Replaces `path` with `content` at once: a reader sees the old file or the
 * new one, never half of it.
 */
export async function writeAtomically(
  path: string,
  content: string | Buffer,
): Promise<void> {
  const temporary = `${path}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(temporary, content);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
