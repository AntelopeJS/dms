import { type FSWatcher, watch } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { detach } from "./detach";
import { MISSING_FILE, parseFsError } from "./files";

/** How often a missing directory is looked for. */
const MISSING_POLL_MS = 500;

/**
 * A watch on the entries of one directory that outlives the directory: while
 * it does not exist, as before it is made or once a git checkout removed it,
 * it is looked for every {@link MISSING_POLL_MS} ms and watched again.
 * `changed` is told the entry that changed, or `null` when the directory went
 * or was found again and any of them may have.
 */
export class DirectoryWatch {
  private watcher: FSWatcher | undefined;
  private poll: NodeJS.Timeout | undefined;

  constructor(
    private readonly directory: string,
    private readonly changed: (filename: string | null) => void,
  ) {}

  /** Starts watching, unless it watches or looks for the directory already. */
  arm(): void {
    if (this.watcher || this.poll) return;
    try {
      const watcher = watch(this.directory, (_event, filename) => {
        if (
          filename === basename(this.directory) ||
          (filename !== null && isAbsolute(filename))
        ) {
          this.lost(watcher);
        } else {
          this.changed(filename);
        }
      });
      watcher.on("error", () => this.lost(watcher));
      this.watcher = watcher;
    } catch (error) {
      if (parseFsError(error).code === MISSING_FILE) this.look();
      else Logging.Warn(`[DMS] ${this.directory} cannot be watched:`, error);
    }
  }

  /** Stops watching and looking. */
  close(): void {
    this.watcher?.close();
    this.watcher = undefined;
    clearInterval(this.poll);
    this.poll = undefined;
  }

  /**
   * `watcher` reported an error or its own directory, which is how a deleted one ends: a watcher never follows the one made in its place.
   * Linux names the directory by its basename and Windows by its full path, `\\?\C:\app\mockups`, while an entry always comes as a bare name.
   */
  private lost(watcher: FSWatcher): void {
    watcher.close();
    if (this.watcher !== watcher) return;
    this.watcher = undefined;
    this.look();
    this.changed(null);
  }

  private look(): void {
    this.poll = setInterval(() => detach(this.lookOnce()), MISSING_POLL_MS);
    this.poll.unref();
  }

  private async lookOnce(): Promise<void> {
    try {
      await stat(this.directory);
    } catch {
      return;
    }
    if (!this.poll) return;
    clearInterval(this.poll);
    this.poll = undefined;
    this.arm();
    this.changed(null);
  }
}
