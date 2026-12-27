import { Logging } from "@antelopejs/interface-core/logging";
import { keepDefinitions } from "./composition-history";
import {
  compositionsDirectory,
  definitionNameOf,
  readDefinitions,
} from "../utils/named-compositions";
import { detach } from "./detach";
import { DirectoryWatch } from "./directory-watch";

/** How long a burst of writes to one definition is waited out before it is read. */
const SETTLE_MS = 40;

/**
 * A watch on a project's `design/components/`: once the writes to a named
 * composition settle, it is kept in its history and `changed` is told its
 * name, or undefined when the watch cannot tell which one changed.
 */
export class DefinitionsWatch {
  private readonly directory: DirectoryWatch;
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly projectRoot: string,
    private readonly changed: (name: string | undefined) => void,
  ) {
    this.directory = new DirectoryWatch(
      compositionsDirectory(projectRoot),
      (filename) => this.fileChanged(filename),
    );
  }

  /** Starts watching, unless it watches already: a `design/components/` made later is followed too. */
  arm(): void {
    this.directory.arm();
  }

  /** Stops watching, and drops every read waiting out a burst. */
  close(): void {
    this.directory.close();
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
