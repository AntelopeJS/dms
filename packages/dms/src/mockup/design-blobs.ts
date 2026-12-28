import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { MISSING_FILE, parseFsError, writeAtomically } from "./files";

const BLOBS_DIRECTORY = "blobs";
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** Decodes the name of a blob: the SHA-256 of its bytes. */
export const blobHashSchema = z.string().regex(SHA256_HEX);

function blobPath(directory: string, hash: string): string {
  return join(directory, BLOBS_DIRECTORY, hash);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return false;
    throw error;
  }
}

/** Keeps each of `files` in the history at `directory` as a blob named after its bytes, written once, and answers the blob's name by file. */
export async function writeBlobs(
  directory: string,
  files: ReadonlyMap<string, Buffer>,
): Promise<Record<string, string>> {
  await mkdir(join(directory, BLOBS_DIRECTORY), { recursive: true });
  const named: Record<string, string> = {};
  for (const [file, bytes] of files) {
    const hash = createHash("sha256").update(bytes).digest("hex");
    named[file] = hash;
    const path = blobPath(directory, hash);
    if (!(await exists(path))) await writeAtomically(path, bytes);
  }
  return named;
}

/** The bytes of the blob `hash` of the history at `directory`, or undefined when it is gone. */
export async function readBlob(
  directory: string,
  hash: string,
): Promise<Buffer | undefined> {
  try {
    return await readFile(blobPath(directory, hash));
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return undefined;
    throw error;
  }
}

/** Drops every blob of the history at `directory` that `kept` does not name. */
export async function dropBlobs(
  directory: string,
  kept: ReadonlySet<string>,
): Promise<void> {
  const blobs = await readdir(join(directory, BLOBS_DIRECTORY));
  await Promise.all(
    blobs
      .filter((blob) => !kept.has(blob))
      .map((blob) => rm(blobPath(directory, blob), { force: true })),
  );
}
