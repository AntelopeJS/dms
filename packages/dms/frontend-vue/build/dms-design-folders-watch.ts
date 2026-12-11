import { existsSync, type FSWatcher, watch } from "node:fs";
import { normalizePath } from "vite";

/** The part of Vite's file watcher that {@link watchFolders} uses. */
interface FolderWatcher {
  add(path: string): void;
  on(event: "unlinkDir", listener: (path: string) => void): void;
  emit(event: "change", path: string): void;
}

/**
 * Has `watcher` watch each of `folders`, once it exists and again each time
 * it comes back after a deletion, and `reported` an event for a file that
 * exists as its folder appears, since the watcher reports none of what a new
 * folder already holds.
 *
 * It never asks the watcher for a folder that does not exist: two missing
 * folders of one parent make it lose the later one, so a native watch of
 * `projectRoot` says when a folder appears. Returns the function that ends it.
 */
export function watchFolders(
  watcher: FolderWatcher,
  projectRoot: string,
  folders: readonly string[],
  reported: (folder: string) => string | undefined,
): () => void {
  const watched = new Set<string>();
  const paths = new Map(
    folders.map((folder) => [normalizePath(folder), folder]),
  );
  const add = (announce: boolean): void => {
    for (const [key, folder] of paths) {
      if (watched.has(key) || !existsSync(folder)) continue;
      watched.add(key);
      watcher.add(folder);
      const file = announce ? reported(folder) : undefined;
      if (file !== undefined && existsSync(file)) watcher.emit("change", file);
    }
  };
  add(false);
  let native: FSWatcher | undefined;
  try {
    native = watch(projectRoot, { persistent: false }, () => {
      add(true);
    });
    native.on("error", () => {
      native?.close();
    });
  } catch {
    native = undefined;
  }
  watcher.on("unlinkDir", (path) => {
    if (watched.delete(normalizePath(path))) add(true);
  });
  return () => {
    native?.close();
  };
}
