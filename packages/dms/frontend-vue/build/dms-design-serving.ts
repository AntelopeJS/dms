import { existsSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { type Connect, normalizePath } from "vite";
import { draftFolders } from "./dms-design-drafts.ts";
import { serveFolders } from "./dms-design-folders.ts";
import {
  DESIGN_DIRECTORY,
  SYSTEMS_DIRECTORY,
  systemFolders,
} from "./dms-design-systems.ts";

const UNSERVABLE = /["#?\\\p{Cc}]/u;
const FS_PREFIX = "/@fs/";
const SERVED_SYSTEM_FILE = /^([a-z0-9][a-z0-9-]{0,63})\/(brand|fonts)\/./u;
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
 * Whether `request`, a file path, is a file of `systems`, the `design-systems/`
 * folder, that the server may not serve: any file but one of a system's
 * `brand/` or `fonts/`, or one of them whose real path leaves its folder.
 */
function unservedSystemFile(systems: string, request: string): boolean {
  const file = resolve(request);
  if (!isOnDiskInside(systems, file)) return false;
  const named = (path: string): string =>
    IGNORES_CASE ? path.toLowerCase() : path;
  const inside = relative(named(systems), named(file)).split(sep).join("/");
  const match = SERVED_SYSTEM_FILE.exec(inside);
  const [, name = "", folder = ""] = match ?? [];
  return (
    match === null || leavesItsFolder([join(systems, name, folder)], request)
  );
}

type Refusal = (
  request: { readonly url?: string },
  response: { statusCode: number; end(): void },
  next: () => void,
) => void;

function refusing(base: string, refuses: (file: string) => boolean): Refusal {
  return (request, response, next) => {
    const file =
      request.url === undefined ? undefined : requestedPath(request.url, base);
    if (file !== undefined && refuses(file)) {
      response.statusCode = 403;
      response.end();
      return;
    }
    next();
  };
}

/**
 * Middleware that answers 403 for a request of a file under one of `folders`
 * whose real path leaves that folder, as a link out of `design/brand/` would.
 */
export function refuseLinksOut(
  folders: readonly string[],
  base: string,
): Refusal {
  return refusing(base, (file) => leavesItsFolder(folders, file));
}

/**
 * Middleware that answers 403 for a request of a file under `systems`, the
 * `design-systems/` folder the server may serve from, unless it is a file of
 * `<name>/brand/` or `<name>/fonts/` whose real path stays in that folder: a
 * system's layout files, its `platform.json` and a link out are not served.
 */
export function refuseUnservedSystemFiles(
  systems: string,
  base: string,
): Refusal {
  return refusing(base, (file) => unservedSystemFile(systems, file));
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

/** The folders of the `design/` folder of `projectRoot` the development server serves, by their real path. */
export function servedFolders(projectRoot: string): string[] {
  const directory = join(projectRoot, DESIGN_DIRECTORY);
  const root = existsSync(directory)
    ? realpathSync(directory)
    : join(realpathSync(projectRoot), DESIGN_DIRECTORY);
  return ["brand", "fonts"].map((folder) => join(root, folder));
}

/** The `design-systems/` folder of `projectRoot`, by its real project path, which may not exist yet. */
export function systemsDirectory(projectRoot: string): string {
  return join(realpathSync(projectRoot), SYSTEMS_DIRECTORY);
}

/**
 * Serves the files of `design/brand/` and `design/fonts/` that stay in their
 * folder, those of `<name>/brand/` and `<name>/fonts/` of `design-systems/`
 * that do too, and the mockups' drafts and every design system under
 * `@dms-design/`.
 */
export function serveDesignFiles(
  served: readonly string[],
  projectRoot: string,
  server: { readonly config: { readonly base: string } },
): Connect.NextHandleFunction {
  const { base } = server.config;
  const refuse = refuseLinksOut(served, base);
  const refuseSystems = refuseUnservedSystemFiles(
    systemsDirectory(projectRoot),
    base,
  );
  const folders = serveFolders(
    [draftFolders(projectRoot), systemFolders(projectRoot)],
    base,
  );
  return (request, response, next) =>
    refuse(request, response, () =>
      refuseSystems(request, response, () => folders(request, response, next)),
    );
}
