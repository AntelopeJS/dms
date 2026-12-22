import { type FSWatcher, watch } from "node:fs";
import { stat } from "node:fs/promises";
import { Logging } from "@antelopejs/interface-core/logging";
import { keepDefinitions } from "./composition-history";
import {
  compositionsDirectory,
  definitionNameOf,
  readDefinitions,
} from "../utils/named-compositions";
import { detach } from "./detach";
import { MISSING_FILE, parseFsError } from "./files";

/** How long a burst of writes to one definition is waited out before it is read. */
const SETTLE_MS = 40;

/** How often a missing `design/components/` is looked for, as the mockups directory is for a new mockup. */
const MISSING_POLL_MS = 500;

/**
 * A watch on a project's `design/components/`: once the writes to a named
 * composition settle, it is kept in its history and `changed` is told its
 * name, or undefined when the watch cannot tell which one changed.
 */
export class DefinitionsWatch {
  private watcher: FSWatcher | undefined;
  private poll: NodeJS.Timeout | undefined;
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly projectRoot: string,
    private readonly changed: (name: string | undefined) => void,
  ) {}

  /**
   * Starts watching, unless it watches already. While `design/components/`
   * does not exist, it looks for it every {@link MISSING_POLL_MS} ms, and
   * watches it once it appears: a definition made after a viewer subscribed
   * is followed too.
   */
  arm(): void {
    if (this.watcher || this.poll) return;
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
        return;
      }
      this.poll = setInterval(
        () => detach(this.lookFor(directory)),
        MISSING_POLL_MS,
      );
      this.poll.unref();
    }
  }

  /** Watches `directory` once it exists, and reads the definitions it holds once their writes settle. */
  private async lookFor(directory: string): Promise<void> {
    try {
      await stat(directory);
    } catch {
      return;
    }
    if (!this.poll) return;
    clearInterval(this.poll);
    this.poll = undefined;
    this.arm();
    this.fileChanged(null);
  }

  /** Stops watching, and drops every read waiting out a burst. */
  close(): void {
    this.watcher?.close();
    this.watcher = undefined;
    clearInterval(this.poll);
    this.poll = undefined;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private fileChanged(filename: string | null): void {
    const name = filename === null ? "" : (definitionNameOf(filename) ?? "");
    if (filename !== null && !name) return;
    clearTimeout(this.timers.get(name));
    this.timers.set(
      name,
      setTimeout(() => detach(this.settled(name)), SETTLE_MS),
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
