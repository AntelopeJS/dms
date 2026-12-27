import { join } from "node:path";
import { DESIGN_SYSTEMS_DIRECTORY } from "../implementations/dms-builder/engine/design-systems";
import { DirectoryWatch } from "./directory-watch";

/** How long a burst of writes under `design-systems/` is waited out before `changed` is told. */
const SETTLE_MS = 40;

/**
 * A watch on a project's `design-systems/`: once the writes to it settle,
 * `changed` is told, so a mockup that named a system the project did not list
 * is read again when the system appears.
 */
export class DesignSystemsWatch {
  private readonly directory: DirectoryWatch;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    projectRoot: string,
    private readonly changed: () => void,
  ) {
    this.directory = new DirectoryWatch(
      join(projectRoot, DESIGN_SYSTEMS_DIRECTORY),
      () => this.fileChanged(),
    );
  }

  /** Starts watching, unless it watches already. */
  arm(): void {
    this.directory.arm();
  }

  /** Stops watching, and drops the read waiting out a burst. */
  close(): void {
    this.directory.close();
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
