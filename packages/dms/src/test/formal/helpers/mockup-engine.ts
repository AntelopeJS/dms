import fs from "node:fs";
import path from "node:path";
import {
  defaultMockupsDir,
  designHistoryDirectory,
  endMockupEngine,
  historyDirectory,
  mockupNameSchema,
  projectRootOf,
  startMockupEngine,
} from "../../../mockup";

/** What a suite that runs the mockup engine can do about the mockups the tools write. */
export interface MockupEngine {
  /** Removes every mockup written since the suite began with its history, every design system history begun since, and each folder that did not exist then once it is empty. */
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

/** `mockups/`, the folder of every mockup's history, and the folder of every design system's history, which a mockup's save begins. */
function writtenFolders() {
  const mockups = defaultMockupsDir();
  const histories = path.dirname(
    historyDirectory(mockups, mockupNameSchema.parse("mockup")),
  );
  const designs = path.dirname(
    designHistoryDirectory(projectRootOf(mockups), "default"),
  );
  return { mockups, histories, designs };
}

/** The folders whose entries the suite's writes add. */
function entryFolders(): string[] {
  const { mockups, histories, designs } = writtenFolders();
  return [mockups, histories, designs];
}

/** {@link entryFolders}, then the `.antelope/` that holds the histories. */
function engineFolders(): string[] {
  const { histories } = writtenFolders();
  return [...entryFolders(), path.dirname(histories)];
}

/**
 * Runs the mockup engine for a suite, as the project runs in development, so the mockup tools work
 * instead of refusing. The tools write under `mockups/` of the project, each mockup's history
 * under `.antelope/mockup-history/` beside it, and the design version a save was made with under
 * `.antelope/design-history/`, so the suite puts all three back as it found them.
 */
export function useMockupEngine(): MockupEngine {
  const found = new Map<string, ReadonlySet<string>>();
  const existed = new Set<string>();

  function clear(): void {
    for (const folder of entryFolders()) {
      if (!fs.existsSync(folder)) continue;
      const kept = found.get(folder);
      for (const name of fs.readdirSync(folder)) {
        if (!kept?.has(name)) {
          fs.rmSync(path.join(folder, name), { recursive: true, force: true });
        }
      }
    }
    removeEmpty(engineFolders(), existed);
  }

  before(() => {
    for (const folder of engineFolders())
      if (fs.existsSync(folder)) existed.add(folder);
    for (const folder of entryFolders()) {
      found.set(
        folder,
        new Set(fs.existsSync(folder) ? fs.readdirSync(folder) : []),
      );
    }
    startMockupEngine();
  });
  after(() => {
    endMockupEngine();
    clear();
  });
  return { clear };
}
