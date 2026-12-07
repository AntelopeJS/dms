import fs from "node:fs";
import path from "node:path";
import {
  defaultMockupsDir,
  endMockupEngine,
  historyDirectory,
  mockupNameSchema,
  startMockupEngine,
} from "../../../mockup";

/** What a suite that runs the mockup engine can do about the mockups the tools write. */
export interface MockupEngine {
  /** Removes every mockup written since the suite began with its history, and each folder that did not exist then once it is empty. */
  clear(): void;
}

/** Removes each of `folders` in order that did not exist when the suite began and is now empty. */
function removeEmpty(
  folders: readonly string[],
  existed: ReadonlySet<string>,
): void {
  for (const folder of folders) {
    if (existed.has(folder) || !fs.existsSync(folder)) continue;
    if (fs.readdirSync(folder).length === 0) fs.rmdirSync(folder);
  }
}

/** `mockups/`, then the folder of every mockup's history and the `.antelope/` that holds it. */
function engineFolders(): string[] {
  const mockups = defaultMockupsDir();
  const histories = path.dirname(
    historyDirectory(mockups, mockupNameSchema.parse("mockup")),
  );
  return [mockups, histories, path.dirname(histories)];
}

/**
 * Runs the mockup engine for a suite, as the project runs in development, so the mockup tools work
 * instead of refusing. The tools write under `mockups/` of the project, and each mockup's history
 * under `.antelope/mockup-history/` beside it, so the suite puts both back as it found them.
 */
export function useMockupEngine(): MockupEngine {
  const found = new Set<string>();
  const existed = new Set<string>();

  function clear(): void {
    const folders = engineFolders();
    for (const folder of folders.slice(0, 2)) {
      if (!fs.existsSync(folder)) continue;
      for (const name of fs.readdirSync(folder)) {
        if (!found.has(name)) {
          fs.rmSync(path.join(folder, name), { recursive: true, force: true });
        }
      }
    }
    removeEmpty(folders, existed);
  }

  before(() => {
    const folders = engineFolders();
    for (const folder of folders)
      if (fs.existsSync(folder)) existed.add(folder);
    const [mockups] = folders;
    if (mockups !== undefined && fs.existsSync(mockups)) {
      for (const name of fs.readdirSync(mockups)) found.add(name);
    }
    startMockupEngine();
  });
  after(() => {
    endMockupEngine();
    clear();
  });
  return { clear };
}
