import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { normalizePath } from "vite";
import {
  type FolderAnswer,
  folderAnswer,
  isLink,
  type ServedFolders,
} from "./dms-design-folders.ts";

/** Where the development server serves a mockup's draft of the design system: its `faces.css`, and its logo and font files. */
const DRAFTS_PATH = "@dms-design/drafts/";

const MOCKUPS_DIRECTORY = "mockups";
const DRAFT_DIRECTORY = "design-draft";

/** The draft folder of `mockup`, when it is a folder of its own, reached through no link. */
function draftRoot(projectRoot: string, mockup: string): string | undefined {
  const mockups = join(projectRoot, MOCKUPS_DIRECTORY);
  const draft = join(mockups, mockup, DRAFT_DIRECTORY);
  if (!existsSync(draft)) return undefined;
  const expected = join(realpathSync(mockups), mockup, DRAFT_DIRECTORY);
  return realpathSync(draft) === expected && !isLink(draft) ? draft : undefined;
}

/** The mockups' drafts of the design system, served under `<base>@dms-design/drafts/<mockup>/`. */
export function draftFolders(projectRoot: string): ServedFolders {
  return {
    path: DRAFTS_PATH,
    folderOf: (mockup) => draftRoot(projectRoot, mockup),
  };
}

/**
 * What a request for `url` gets from the drafts the development server
 * serves under `<base>@dms-design/drafts/<mockup>/`, or undefined for a URL
 * outside it (see {@link folderAnswer}).
 */
export function draftAnswer(
  projectRoot: string,
  url: string,
  base: string,
): FolderAnswer | undefined {
  return folderAnswer([draftFolders(projectRoot)], url, base);
}

const DRAFT_CHANGED = "dms:design-draft-changed";
const DRAFT_FILE = /^mockups\/([a-z0-9][a-z0-9-]{0,63})\/design-draft\/./u;

/** The part of a Vite environment that {@link reportDraftChange} sends through. */
interface DraftEnvironment {
  readonly name: string;
  readonly hot: {
    send(message: {
      type: "custom";
      event: string;
      data: { mockup: string };
    }): void;
  };
}

/**
 * Sends `dms:design-draft-changed` with the mockup's name to the dashboard
 * when `file` is a file of a mockup's design draft, written by any process,
 * and answers whether it is one.
 */
export function reportDraftChange(
  environment: DraftEnvironment,
  projectRoot: string,
  file: string,
): boolean {
  const projectPath = normalizePath(projectRoot);
  const path = normalizePath(file);
  if (!path.startsWith(`${projectPath}/`)) return false;
  const mockup = DRAFT_FILE.exec(path.slice(projectPath.length + 1))?.[1];
  if (mockup === undefined) return false;
  if (environment.name === "client") {
    environment.hot.send({
      type: "custom",
      event: DRAFT_CHANGED,
      data: { mockup },
    });
  }
  return true;
}

/** Has `watcher` watch the project's `mockups/` folder, when it exists, so a write to a draft reaches {@link reportDraftChange}. */
export function watchDrafts(
  watcher: { add(path: string): void },
  projectRoot: string,
): void {
  const mockups = join(projectRoot, MOCKUPS_DIRECTORY);
  if (existsSync(mockups)) watcher.add(mockups);
}
