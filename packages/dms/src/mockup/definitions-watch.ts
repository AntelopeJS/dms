import { type FSWatcher, watch } from "node:fs";
import { Logging } from "@antelopejs/interface-core/logging";
import { keepDefinitions } from "./composition-history";
import { compositionsDirectory, readDefinitions } from "./compositions";
import { MISSING_FILE, parseFsError } from "./files";

/** How long a burst of writes to one definition is waited out before it is read. */
const SETTLE_MS = 40;

const DEFINITION_FILE = /^(.+)\.json$/;

/**
 * A watch on a project's `design/components/`: once the writes to a named
 * composition settle, it is kept in its history and `changed` is told its
 * name, or undefined when the watch cannot tell which one changed.
 */
export class DefinitionsWatch {
  private watcher: FSWatcher | undefined;
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly projectRoot: string,
    private readonly changed: (name: string | undefined) => void,
  ) {}

  /** Starts watching, unless it watches already or the directory does not exist yet. */
  arm(): void {
    if (this.watcher) return;
    const directory = compositionsDirectory(this.projectRoot);
    try {
      const watcher = watch(directory, (_event, filename) =>
        this.fileChanged(filename),
      );
      watcher.on("error", () => {
        watcher.close();
        if (this.watcher === watcher) this.watcher = undefined;
      });
      this.watcher = watcher;
    } catch (error) {
      if (parseFsError(error).code !== MISSING_FILE) {
        Logging.Warn(`[DMS] ${directory} cannot be watched:`, error);
      }
    }
  }

  /** Stops watching, and drops every read waiting out a burst. */
  close(): void {
    this.watcher?.close();
    this.watcher = undefined;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private fileChanged(filename: string | null): void {
    const name =
      filename === null ? "" : (DEFINITION_FILE.exec(filename)?.[1] ?? "");
    if (filename !== null && !name) return;
    clearTimeout(this.timers.get(name));
    this.timers.set(
      name,
      setTimeout(() => void this.settled(name), SETTLE_MS),
    );
  }

  private async settled(name: string): Promise<void> {
    this.timers.delete(name);
    if (name) {
      try {
        await keepDefinitions(
          this.projectRoot,
          [name],
          await readDefinitions(this.projectRoot),
        );
      } catch (error) {
        Logging.Warn(
          `[DMS] named composition "${name}": its history could not be kept`,
          error,
        );
      }
    }
    this.changed(name || undefined);
  }
}
