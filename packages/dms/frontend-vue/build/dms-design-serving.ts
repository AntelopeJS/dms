import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizePath } from "vite";

const UNSERVABLE = /["#?\\\p{Cc}]/u;
const FS_PREFIX = "/@fs/";
const DRIVE_PATH = /^\/[A-Za-z]:\//u;
const IGNORES_CASE = existsSync(fileURLToPath(import.meta.url).toUpperCase());

/** A file of `design/` the server may serve, by its real path, or why it may not. */
type Served = { readonly file: string } | { readonly problem: string };

function isInside(directory: string, path: string): boolean {
  const fromDirectory = relative(directory, path);
  return (
    fromDirectory !== "" &&
    fromDirectory !== ".." &&
    !fromDirectory.startsWith(`..${sep}`) &&
    !isAbsolute(fromDirectory)
  );
}

function requestedPath(url: string, base: string): string | undefined {
  let pathname: string;
  try {
    pathname = decodeURI(new URL(url, "http://localhost").pathname);
  } catch {
    return undefined;
  }
  const path = pathname.startsWith(base)
    ? `/${pathname.slice(base.length)}`
    : pathname;
  if (!path.startsWith(FS_PREFIX)) return path;
  const file = path.slice(FS_PREFIX.length - 1);
  return sep === "\\" && DRIVE_PATH.test(file) ? file.slice(1) : file;
}

function isOnDiskInside(directory: string, path: string): boolean {
  return IGNORES_CASE
    ? isInside(directory.toLowerCase(), path.toLowerCase())
    : isInside(directory, path);
}

function leavesItsFolder(folders: readonly string[], request: string): boolean {
  const file = resolve(request);
  const folder = folders.find((candidate) => isOnDiskInside(candidate, file));
  if (folder === undefined) return false;
  try {
    return !isOnDiskInside(folder, realpathSync(file));
  } catch (error) {
    return !(
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    );
  }
}

/**
 * Middleware that answers 403 for a request of a file under one of `folders`
 * whose real path leaves that folder, as a link out of `design/brand/` would.
 */
export function refuseLinksOut(
  folders: readonly string[],
  base: string,
): (
  request: { readonly url?: string },
  response: { statusCode: number; end(): void },
  next: () => void,
) => void {
  return (request, response, next) => {
    const file =
      request.url === undefined ? undefined : requestedPath(request.url, base);
    if (file !== undefined && leavesItsFolder(folders, file)) {
      response.statusCode = 403;
      response.end();
      return;
    }
    next();
  };
}

/**
 * The URL a stylesheet names `served` by: its path, behind a `/` when it
 * starts with a Windows drive, since CSS tools rebase a URL without one as
 * relative.
 */
export function stylesheetUrl(served: Served): Served {
  return "file" in served && !served.file.startsWith("/")
    ? { file: `/${served.file}` }
    : served;
}

/** The file at `path` of the `design/` folder at `root`, by its real path, or why it is not served. */
export function servedFile(root: string, path: string): Served {
  const file = join(root, path);
  if (!existsSync(file)) return { problem: "does not exist" };
  const real = realpathSync(file);
  const folder = path.slice(0, path.indexOf("/"));
  if (!isInside(join(root, folder), real)) {
    return { problem: `leads out of ${folder}/ through a link` };
  }
  if (!statSync(real).isFile()) return { problem: "is not a file" };
  const served = normalizePath(real);
  return UNSERVABLE.test(served)
    ? {
        problem:
          'has a ", #, ?, \\ or control character in its real path, which a URL cannot hold',
      }
    : { file: served };
}
