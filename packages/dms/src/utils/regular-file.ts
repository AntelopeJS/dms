import { constants } from "node:fs";
import { type FileHandle, lstat, open, realpath } from "node:fs/promises";
import { basename, isAbsolute, relative, sep } from "node:path";
import { z } from "zod";

/** What reading a project file gave: its text, nothing because it does not exist, or why it was refused. */
export type RegularFileRead =
  | { kind: "text"; text: string }
  | { kind: "missing" }
  | { kind: "refused"; reason: string };

const MISSING_FILE = "ENOENT";
const CHUNK_BYTES = 1024 * 1024;
const OPEN_FLAGS =
  constants.O_RDONLY |
  (constants.O_NONBLOCK ?? 0) |
  (constants.O_NOFOLLOW ?? 0);
const fsCode = z
  .object({ code: z.string().optional() })
  .catch({})
  .transform(({ code }) => code);

/** Whether `path` is `directory` or lies under it, both already resolved. */
export function isInside(directory: string, path: string): boolean {
  const to = relative(directory, path);
  return to !== ".." && !to.startsWith(`..${sep}`) && !isAbsolute(to);
}

const refused = (reason: string): RegularFileRead => ({
  kind: "refused",
  reason,
});

/** Why the file system refused `path`, by its error code. */
const refusal = (error: unknown): RegularFileRead =>
  refused(`cannot be read (${fsCode.parse(error) ?? "unknown error"})`);

const tooLarge = (maxBytes: number) =>
  refused(`is larger than ${maxBytes} bytes`);

/** Whether the resolved `path` lies under one of `roots` once their own links resolve. */
async function isUnderARoot(
  path: string,
  roots: readonly string[],
): Promise<boolean> {
  for (const root of roots) {
    try {
      if (isInside(await realpath(root), path)) return true;
    } catch {
      continue;
    }
  }
  return false;
}

/** The bytes of `handle`, or undefined once they pass `maxBytes`. */
async function boundedBytes(
  handle: FileHandle,
  maxBytes: number,
): Promise<Buffer | undefined> {
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const chunk = Buffer.alloc(Math.min(CHUNK_BYTES, maxBytes + 1 - total));
    const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
    if (bytesRead === 0) return Buffer.concat(chunks, total);
    chunks.push(chunk.subarray(0, bytesRead));
    total += bytesRead;
    if (total > maxBytes) return undefined;
  }
}

/** The text of the open `handle` when it is a regular file of at most `maxBytes`. */
async function handleText(
  handle: FileHandle,
  maxBytes: number,
): Promise<RegularFileRead> {
  const found = await handle.stat();
  if (found.isDirectory()) return refused("is a directory");
  if (!found.isFile()) return refused("is not a regular file");
  if (found.size > maxBytes) return tooLarge(maxBytes);
  const bytes = await boundedBytes(handle, maxBytes);
  return bytes === undefined
    ? tooLarge(maxBytes)
    : { kind: "text", text: bytes.toString("utf8") };
}

/**
 * The UTF-8 text of `path` when it is a regular file of at most `maxBytes`
 * that lies under one of `roots` once links resolve. The file is opened
 * without following a link and without blocking, and only what the open
 * handle shows is trusted: a pipe or a larger file put in its place after
 * the checks is refused, never waited on or read whole. A missing file reads
 * as missing; a link that leads nowhere or out of every root, a directory, a
 * pipe or any other kind of file, a larger file, or one the file system
 * refuses is refused with why, the reason naming the first root. It never
 * throws on account of the file.
 */
export async function readRegularFile(
  path: string,
  roots: readonly [string, ...string[]],
  maxBytes: number,
): Promise<RegularFileRead> {
  try {
    await lstat(path);
  } catch (error) {
    return fsCode.parse(error) === MISSING_FILE
      ? { kind: "missing" }
      : refusal(error);
  }
  let resolved: string;
  try {
    resolved = await realpath(path);
  } catch (error) {
    return fsCode.parse(error) === MISSING_FILE
      ? refused("is a link that leads nowhere")
      : refusal(error);
  }
  if (!(await isUnderARoot(resolved, roots))) {
    return refused(
      `leads out of the ${basename(roots[0])} directory through a link`,
    );
  }
  let handle: FileHandle | undefined;
  try {
    handle = await open(resolved, OPEN_FLAGS);
    return await handleText(handle, maxBytes);
  } catch (error) {
    return refusal(error);
  } finally {
    await handle?.close().catch(() => undefined);
  }
}
