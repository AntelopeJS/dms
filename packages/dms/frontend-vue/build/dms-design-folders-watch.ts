import {
  existsSync,
  type FSWatcher,
  readdirSync,
  statSync,
  watch,
} from "node:fs";
import { join } from "node:path";
import { normalizePath } from "vite";

/** The part of Vite's file watcher that {@link watchFolders} uses. */
interface FolderWatcher {
  add(path: string): void;
  on(event: "unlinkDir", listener: (path: string) => void): void;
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
 * Has `watcher` watch each of `folders`, once it exists and again each time
 * it comes back after a deletion.
 *
 * A folder that exists at the start goes to the watcher. One that appears
 * later is watched natively and recursively instead, and `watcher` is told of
 * each file it holds and of each change below it as a `change`, or an
 * `unlink` for a file that went away: the watcher ignores what a path
 * already holds when it is added, so a file written together with the folder
 * would never be reported, and it loses a path when two missing sibling paths
 * are added together, so it cannot be asked for a folder that does not exist
 * yet. A native watch of `projectRoot` says when a folder appears or goes
 * away. Returns the function that ends it.
 */
export function watchFolders(
  watcher: FolderWatcher,
  projectRoot: string,
  folders: readonly string[],
): () => void {
  const watched = new Map<string, FSWatcher | undefined>();
  const paths = new Map(
    folders.map((folder) => [normalizePath(folder), folder]),
  );
  const tell = (file: string): void => {
    try {
      if (!existsSync(file)) watcher.emit("unlink", file);
      else if (statSync(file).isFile()) watcher.emit("change", file);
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
  const follow = (folder: string): FSWatcher | undefined => {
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
    for (const file of filesUnder(folder)) tell(file);
    return native;
  };
  const forget = (key: string): void => {
    watched.get(key)?.close();
    watched.delete(key);
  };
  const add = (appeared: boolean): void => {
    for (const [key, folder] of paths) {
      if (watched.has(key)) {
        if (!existsSync(folder)) forget(key);
        continue;
      }
      if (!existsSync(folder)) continue;
      if (appeared) watched.set(key, follow(folder));
      else {
        watched.set(key, undefined);
        watcher.add(folder);
      }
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
    forget(normalizePath(path));
    add(true);
  });
  return () => {
    native?.close();
    for (const key of watched.keys()) forget(key);
    for (const timer of settling.values()) clearTimeout(timer);
    settling.clear();
  };
}
