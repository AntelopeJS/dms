import {
  existsSync,
  type FSWatcher,
  readdirSync,
  statSync,
  watch,
} from "node:fs";
import { join } from "node:path";

/** The part of Vite's file watcher that {@link watchFolders} uses. */
interface FolderWatcher {
  emit(event: "change" | "unlink", path: string): void;
}

/** How long a file is quiet before its changes are reported once, as a write is often two native events (truncate, then data). */
const SETTLE_MS = 25;

/** Every file under `folder`, at any depth; none when it is not readable. */
function filesUnder(folder: string): string[] {
  try {
    return readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name));
  } catch {
    return [];
  }
}

/**
 * Tells `watcher` of the changes below each of `folders`, once it exists and
 * again each time it comes back after a deletion.
 *
 * Each folder is watched natively and recursively, and `watcher` is told of
 * each change below it as a `change`, or an `unlink` for a file that went
 * away, and of each file a folder holds when it appears after the start, or
 * when a folder below it appears: Windows reports a folder moved in alone,
 * not the files it holds. The
 * watcher is never asked for the folders: it would hold a handle on each
 * folder below them, and Windows refuses to rename a folder that holds an
 * open handle, such as a design system's folder moved into
 * `design-systems/`. It also ignores what a path already holds when it is
 * added, and loses a path when two missing sibling paths are added together.
 * A native watch of `projectRoot` says when a folder appears or goes away.
 * Returns the function that ends it.
 */
export function watchFolders(
  watcher: FolderWatcher,
  projectRoot: string,
  folders: readonly string[],
): () => void {
  const watched = new Map<string, FSWatcher | undefined>();
  const tell = (file: string): void => {
    try {
      if (!existsSync(file)) watcher.emit("unlink", file);
      else if (statSync(file).isDirectory()) {
        for (const inner of filesUnder(file)) watcher.emit("change", inner);
      } else if (statSync(file).isFile()) watcher.emit("change", file);
    } catch {
      return;
    }
  };
  const settling = new Map<string, ReturnType<typeof setTimeout>>();
  const settle = (file: string): void => {
    clearTimeout(settling.get(file));
    settling.set(
      file,
      setTimeout(() => {
        settling.delete(file);
        tell(file);
      }, SETTLE_MS),
    );
  };
  const follow = (folder: string, appeared: boolean): FSWatcher | undefined => {
    let native: FSWatcher | undefined;
    try {
      native = watch(
        folder,
        { persistent: false, recursive: true },
        (_event, name) => {
          if (name !== null) settle(join(folder, String(name)));
        },
      );
      native.on("error", () => {
        native?.close();
      });
    } catch {
      native = undefined;
    }
    if (appeared) for (const file of filesUnder(folder)) tell(file);
    return native;
  };
  const forget = (folder: string): void => {
    watched.get(folder)?.close();
    watched.delete(folder);
  };
  const add = (appeared: boolean): void => {
    for (const folder of folders) {
      if (watched.has(folder)) {
        if (!existsSync(folder)) forget(folder);
        continue;
      }
      if (existsSync(folder)) watched.set(folder, follow(folder, appeared));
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
  return () => {
    native?.close();
    for (const folder of watched.keys()) forget(folder);
    for (const timer of settling.values()) clearTimeout(timer);
    settling.clear();
  };
}
