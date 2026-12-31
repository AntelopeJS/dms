import { mkdir, readdir, readFile, stat } from "node:fs/promises";
import { join, sep } from "node:path";
import type { z } from "zod";
import { MISSING_FILE, parseFsError, writeAtomically } from "./files";

/** The name of a file of a history folder: its id, in decimal. */
const ID_FILE = /^(\d+)\.json$/;

/** Whether `file` is named like a file of a history folder. */
export function isIdFile(file: string): boolean {
  return ID_FILE.test(file);
}

/** The names in `folder`, none when it is not there. */
export async function filesIn(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return [];
    throw error;
  }
}

/** What tells one write of `path` apart from another, or undefined when it is not there. */
export async function stampOf(path: string): Promise<string | undefined> {
  try {
    const { ino, mtimeMs, size } = await stat(path);
    return `${ino}:${mtimeMs}:${size}`;
  } catch (error) {
    if (parseFsError(error).code === MISSING_FILE) return undefined;
    throw error;
  }
}

/** A file as last read: what tells its write apart, and what it held, undefined when it did not read. */
export interface Loaded<Value> {
  stamp: string;
  value: Value | undefined;
}

/** How each reader forgets a folder, so a folder that moved or went is forgotten by all. */
const forgetters = new Set<(folder: string) => void>();

/** Forgets what every reader read of `folder` and of the folders inside it. */
export function forgetFolders(folder: string): void {
  for (const forget of forgetters) forget(folder);
}

/** Whether `path` is `folder` or inside it. */
export function isWithin(path: string, folder: string): boolean {
  return path === folder || path.startsWith(`${folder}${sep}`);
}

/**
 * The `{id}.json` files of history folders, each read as `schema` says and
 * kept while its stamp stays the same: a folder of several hundred versions
 * is read again by its stamps alone.
 */
export class HistoryFolders<Value extends { id: number }> {
  private readonly folders = new Map<string, Map<string, Loaded<Value>>>();

  constructor(private readonly schema: z.ZodType<Value>) {
    forgetters.add((folder) => this.forget(folder));
  }

  /** The files of `folder` by id, each with its stamp and what it holds. */
  async files(folder: string): Promise<Map<number, Loaded<Value>>> {
    const before = this.folders.get(folder) ?? new Map<string, Loaded<Value>>();
    const after = new Map<string, Loaded<Value>>();
    const found = new Map<number, Loaded<Value>>();
    await Promise.all(
      (await filesIn(folder)).map(async (file) => {
        const id = ID_FILE.exec(file)?.[1];
        const stamp = id && (await stampOf(join(folder, file)));
        if (!id || !stamp) return;
        const known = before.get(file);
        const loaded =
          known?.stamp === stamp
            ? known
            : { stamp, value: await this.read(join(folder, file), Number(id)) };
        after.set(file, loaded);
        found.set(Number(id), loaded);
      }),
    );
    this.folders.set(folder, after);
    return found;
  }

  /** Writes `value` as the file `{id}.json` of `folder`, and keeps it as read. */
  async write(folder: string, value: Value): Promise<void> {
    await mkdir(folder, { recursive: true });
    const file = `${value.id}.json`;
    await writeAtomically(join(folder, file), `${JSON.stringify(value)}\n`);
    const stamp = await stampOf(join(folder, file));
    if (stamp === undefined) return;
    const known = this.folders.get(folder) ?? new Map<string, Loaded<Value>>();
    known.set(file, { stamp, value });
    this.folders.set(folder, known);
  }

  /** Forgets what was read of `folder` and of the folders inside it. */
  forget(folder: string): void {
    for (const known of this.folders.keys()) {
      if (isWithin(known, folder)) this.folders.delete(known);
    }
  }

  private async read(path: string, id: number): Promise<Value | undefined> {
    try {
      const raw: unknown = JSON.parse(await readFile(path, "utf8"));
      const parsed = this.schema.safeParse(raw);
      return parsed.success && parsed.data.id === id ? parsed.data : undefined;
    } catch (error) {
      if (parseFsError(error).code === MISSING_FILE) return undefined;
      if (error instanceof SyntaxError) return undefined;
      throw error;
    }
  }
}
