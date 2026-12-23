import { type FSWatcher, watch } from "node:fs";
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { Logging } from "@antelopejs/interface-core/logging";
import { DESIGN_SYSTEMS_DIRECTORY } from "../implementations/dms-builder/engine/design-systems";
import { detach } from "./detach";
import { MISSING_FILE, parseFsError } from "./files";

/** How long a burst of writes under `design-systems/` is waited out before `changed` is told. */
const SETTLE_MS = 40;

/** How often a missing `design-systems/` is looked for. */
const MISSING_POLL_MS = 500;

/**
 * A watch on a project's `design-systems/`: once the writes to it settle,
 * `changed` is told, so a mockup that named a system the project did not list
 * is read again when the system appears.
 */
export class DesignSystemsWatch {
  private watcher: FSWatcher | undefined;
  private poll: NodeJS.Timeout | undefined;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly projectRoot: string,
    private readonly changed: () => void,
  ) {}

  /**
   * Starts watching, unless it watches already. While `design-systems/` does
   * not exist, it looks for it every {@link MISSING_POLL_MS} ms and watches it
   * once it appears.
   */
  arm(): void {
    if (this.watcher || this.poll) return;
    const directory = join(this.projectRoot, DESIGN_SYSTEMS_DIRECTORY);
    try {
      const watcher = watch(directory, () => this.fileChanged());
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
    this.fileChanged();
  }

  /** Stops watching, and drops the read waiting out a burst. */
  close(): void {
    this.watcher?.close();
    this.watcher = undefined;
    clearInterval(this.poll);
    this.poll = undefined;
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private fileChanged(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.changed();
    }, SETTLE_MS);
  }
}
