import fs from "node:fs";
import path from "node:path";

/**
 * Whether `candidate` is `folder` or lies under it. ts-morph names a file with
 * `/` and `node:path` with the platform's separator, and Windows ignores the
 * case of a drive letter, so the two are compared through `relative`, never as
 * text.
 *
 * @param paths - The platform's path functions; a spec passes `path.win32`.
 */
export function isInsideFolder(
  folder: string,
  candidate: string,
  paths: typeof path = path,
): boolean {
  const relative = paths.relative(folder, candidate);
  return (
    relative !== ".." &&
    !relative.startsWith(`..${paths.sep}`) &&
    !paths.isAbsolute(relative)
  );
}

/** `target` with the links of its deepest existing ancestor followed. */
function followed(target: string): string {
  if (fs.existsSync(target)) return fs.realpathSync(target);
  const parent = path.dirname(target);
  return parent === target
    ? target
    : path.join(followed(parent), path.basename(target));
}

/**
 * Whether a file written at `candidate`, which may not exist yet, lands in
 * `folder` once every link on its way is followed.
 */
export function landsInFolder(folder: string, candidate: string): boolean {
  return isInsideFolder(followed(folder), followed(candidate));
}

/**
 * `to` relative to `from`, with `/` between its segments: the form the
 * project configuration stores a path in on every platform.
 *
 * @param paths - The platform's path functions; a spec passes `path.win32`.
 */
export function posixRelative(
  from: string,
  to: string,
  paths: typeof path = path,
): string {
  return paths.relative(from, to).split(paths.sep).join("/");
}

/** `start` and each of its parent directories, up to the filesystem root. */
export function* ancestors(start: string): IterableIterator<string> {
  let current = start;
  for (;;) {
    yield current;
    const parent = path.dirname(current);
    if (parent === current) {
      return;
    }
    current = parent;
  }
}
