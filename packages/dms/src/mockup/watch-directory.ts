import { type FSWatcher, watch } from "node:fs";
import { Logging } from "@antelopejs/interface-core/logging";

/**
 * Watches one directory, its own entries only: a sibling mockup it cannot
 * read never stops another from being followed. Undefined when it cannot
 * be watched now; the mockups directory watch arms it again later.
 */
export function watchDirectory(
  directory: string,
  onChange: (filename: string | null) => void,
): FSWatcher | undefined {
  try {
    const watcher = watch(directory, (_event, filename) => onChange(filename));
    watcher.on("error", (error) => {
      Logging.Warn(`[DMS] ${directory} is no longer watched:`, error);
      watcher.close();
    });
    return watcher;
  } catch (error) {
    Logging.Warn(`[DMS] ${directory} cannot be watched:`, error);
    return undefined;
  }
}
