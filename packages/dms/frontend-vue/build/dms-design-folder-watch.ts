import {
  existsSync,
  type FSWatcher,
  mkdtempSync,
  rmSync,
  watch,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const CREATION_MARKER = "dms-design-created";

/** What {@link folderWatch} asks of the context of a build hook. */
interface WatchContext {
  addWatchFile(file: string): void;
  readonly environment: { readonly logger: { warn(message: string): void } };
}

/** The watch {@link folderWatch} gives a plugin. */
interface FolderWatch {
  /**
   * Makes the build in `context` watch `directory`, one that does not exist yet
   * included. A `directory` other than the last one ends the watches of that one.
   */
  readonly add: (context: WatchContext, directory: string) => void;
  /** Ends the watches of the folder's creation, removal and contents until a build adds it again. */
  readonly pause: () => void;
  /** Ends the watches of the folder and removes its marker. */
  readonly close: () => void;
}

/** How {@link folderWatch} watches the contents of its folder. */
interface FolderWatchOptions {
  /** Watches the contents of the folder from the start, not only once it has been missing. */
  readonly contents?: "always";
}

/**
 * The watch of a directory for a watching build, one that does not exist yet
 * included, that moves to another directory when the build asks for one.
 *
 * The build also watches a marker file in a folder of its own in the system's
 * temporary folder. A watch of the parent folder of `directory` writes the
 * marker each time `directory` appears or goes away after the build added it,
 * since a bundler can lose the watch of a folder deleted while it rebuilds, as
 * rolldown does on Windows. Once `directory` has been missing, a watch of
 * `directory` itself writes the marker on each change below it too, since such
 * a bundler keeps no watch of the files of the folder that came back. A failure
 * of a watch or of the write goes to the logger of the build as a warning and
 * ends the watches too.
 */
export function folderWatch(options: FolderWatchOptions = {}): FolderWatch {
  let directory = "";
  let marker: string | undefined;
  let watcher: FSWatcher | undefined;
  let contents: FSWatcher | undefined;
  let warn: ((message: string) => void) | undefined;
  let existed = false;
  let wasMissing = false;
  const stopContents = (): void => {
    contents?.close();
    contents = undefined;
  };
  const stop = (): void => {
    watcher?.close();
    watcher = undefined;
    stopContents();
  };
  const failed = (error: Error): void => {
    stop();
    warn?.(`${directory} is not watched: ${error.message}`);
  };
  const attempt = (action: () => void, excused = () => false): void => {
    try {
      action();
    } catch (error) {
      if (!excused()) {
        failed(error instanceof Error ? error : new Error(String(error)));
      }
    }
  };
  const touch = (file: string): void => {
    attempt(() => writeFileSync(file, String(Date.now())));
  };
  const watchContents = (file: string): void => {
    if (contents !== undefined || !existed) return;
    if (options.contents !== "always" && !wasMissing) return;
    attempt(
      () => {
        const next = watch(
          directory,
          { persistent: false, recursive: true },
          () => {
            touch(file);
          },
        );
        next.on("error", stopContents);
        contents = next;
      },
      () => !existsSync(directory),
    );
  };
  const changed = (file: string): void => {
    const exists = existsSync(directory);
    if (exists === existed) return;
    existed = exists;
    wasMissing = true;
    stopContents();
    watchContents(file);
    touch(file);
  };
  const add = (context: WatchContext, next: string): void => {
    if (next !== directory) {
      stop();
      directory = next;
      wasMissing = false;
    }
    context.addWatchFile(directory);
    existed = existsSync(directory);
    wasMissing ||= !existed;
    const { logger } = context.environment;
    warn = (message) => logger.warn(message);
    attempt(() => {
      if (marker === undefined) {
        const file = join(
          mkdtempSync(join(tmpdir(), "dms-design-created-")),
          CREATION_MARKER,
        );
        writeFileSync(file, "");
        marker = file;
      }
      context.addWatchFile(marker);
      if (watcher !== undefined) return;
      const file = marker;
      watcher = watch(dirname(directory), { persistent: false }, () => {
        changed(file);
      });
      watcher.on("error", failed);
      changed(file);
      watchContents(file);
    });
  };
  const close = (): void => {
    stop();
    if (marker === undefined) return;
    rmSync(dirname(marker), { recursive: true, force: true });
    marker = undefined;
  };
  return { add, pause: stop, close };
}
