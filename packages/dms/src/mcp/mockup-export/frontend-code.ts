import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import type { FrontendModuleMetadata } from "@antelopejs/interface-dms/page";
import { GetFrontendModules } from "../../store/frontend";

/** The folder a package manager installs packages in: a frontend module under it has a version that moves with its code. */
const INSTALLED = `${sep}node_modules${sep}`;

/** What a file was when it was last read: its size, when its bytes and its entry last changed, and the digest of its bytes. */
interface KnownFile {
  size: number;
  mtimeMs: number;
  ctimeMs: number;
  digest: string;
}

/** Each file read by {@link localFrontendDigest}, by path, so a file unchanged since is not read again. */
let read = new Map<string, KnownFile>();

/** Whether a folder of frontend code leaves the entry `name` out: installed packages, and dot entries such as the build output in `.nuxt` and `.output`. */
function isLeftOut(name: string): boolean {
  return name === "node_modules" || name.startsWith(".");
}

/** Every file under `folder`, symbolic links and {@link isLeftOut} entries left out. */
async function filesIn(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(
    () => [],
  );
  const nested = await Promise.all(
    entries
      .filter((entry) => !isLeftOut(entry.name))
      .map(async (entry) => {
        const path = join(folder, entry.name);
        if (entry.isDirectory()) return filesIn(path);
        return entry.isFile() ? [path] : [];
      }),
  );
  return nested.flat();
}

/** The digest of the bytes of `path`, read again only when its size or change times moved since `known` read it; undefined once it is gone. */
async function digestOf(
  path: string,
  known: ReadonlyMap<string, KnownFile>,
  now: Map<string, KnownFile>,
): Promise<string | undefined> {
  const stats = await stat(path).catch(() => undefined);
  if (!stats) return undefined;
  const { size, mtimeMs, ctimeMs } = stats;
  const before = known.get(path);
  if (
    before?.size === size &&
    before.mtimeMs === mtimeMs &&
    before.ctimeMs === ctimeMs
  ) {
    now.set(path, before);
    return before.digest;
  }
  const bytes = await readFile(path).catch(() => undefined);
  if (!bytes) return undefined;
  const digest = createHash("sha1").update(bytes).digest("hex");
  now.set(path, { size, mtimeMs, ctimeMs, digest });
  return digest;
}

/**
 * The digest of the frontend code of each frontend module loaded from a
 * local folder, such as the project's own, whose version stays as its code
 * changes: every file of its layer, by its path in the layer. A module
 * under `node_modules` is left out, as its version says what it serves; one
 * AntelopeJS installs in its own cache folder is read like a local one. A
 * file unchanged since the last call is not read again. `modules` are the
 * frontend modules the project registers, unless a caller names others.
 */
export async function localFrontendDigest(
  modules: readonly Pick<
    FrontendModuleMetadata,
    "name" | "sourcePath"
  >[] = GetFrontendModules(),
): Promise<string> {
  const hash = createHash("sha1");
  const now = new Map<string, KnownFile>();
  const local = modules
    .filter(({ sourcePath }) => !`${sourcePath}${sep}`.includes(INSTALLED))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const { name, sourcePath } of local) {
    for (const file of (await filesIn(sourcePath)).sort()) {
      const digest = await digestOf(file, read, now);
      if (digest) {
        hash.update(`${name}\0${relative(sourcePath, file)}\0${digest}\n`);
      }
    }
  }
  read = now;
  return hash.digest("hex");
}
