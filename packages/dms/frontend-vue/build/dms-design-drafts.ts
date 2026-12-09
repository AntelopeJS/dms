import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { extname, join } from "node:path";
import { type DesignSource, readDesign } from "@antelopejs/dms-design";
import { type Connect, normalizePath } from "vite";
import { fontFaces } from "./dms-design-faces.ts";

/** Where the development server serves a mockup's draft of the design system: its `faces.css`, and its logo and font files. */
export const DRAFTS_PATH = "@dms-design/drafts/";

const MOCKUPS_DIRECTORY = "mockups";
const DRAFT_DIRECTORY = "design-draft";
const REQUEST =
  /^([a-z0-9][a-z0-9-]{0,63})\/(?:(faces\.css)|(brand|fonts)\/([A-Za-z0-9][\w.-]{0,199}))$/u;

const CONTENT_TYPES = new Map([
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".woff2", "font/woff2"],
]);

/** What the development server answers a request for a draft's file. */
export type DraftAnswer =
  { status: 200; type: string; body: string | Buffer } | { status: 403 | 404 };

function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

/** The draft folder of `mockup`, when it is a folder of its own, reached through no link. */
function draftRoot(projectRoot: string, mockup: string): string | undefined {
  const mockups = join(projectRoot, MOCKUPS_DIRECTORY);
  const draft = join(mockups, mockup, DRAFT_DIRECTORY);
  if (!existsSync(draft)) return undefined;
  const expected = join(realpathSync(mockups), mockup, DRAFT_DIRECTORY);
  return realpathSync(draft) === expected && !isLink(draft) ? draft : undefined;
}

function draftDesign(root: string): DesignSource | undefined {
  try {
    return readDesign(root);
  } catch {
    return undefined;
  }
}

function facesOf(root: string, url: string): DraftAnswer {
  const css = fontFaces(root, draftDesign(root), [], (name) =>
    fileOf(root, "fonts", name) === undefined
      ? { problem: "is not a font file of the draft" }
      : { file: `${url}fonts/${name}` },
  );
  return { status: 200, type: "text/css", body: css };
}

/** The file `name` of `folder` in the draft, when it is a file there and no link. */
function fileOf(
  root: string,
  folder: string,
  name: string,
): string | undefined {
  const directory = join(root, folder);
  const file = join(directory, name);
  if (isLink(directory) || isLink(file) || !existsSync(file)) return undefined;
  return lstatSync(file).isFile() ? file : undefined;
}

function answerOf(
  projectRoot: string,
  path: string,
  base: string,
): DraftAnswer {
  const match = REQUEST.exec(path);
  if (match === null) return { status: 404 };
  const [, mockup = "", faces, folder, name] = match;
  const root = draftRoot(projectRoot, mockup);
  if (root === undefined) return { status: 404 };
  if (faces !== undefined) {
    return facesOf(root, `${base}${DRAFTS_PATH}${mockup}/`);
  }
  const type = CONTENT_TYPES.get(extname(name ?? "").toLowerCase());
  const file = fileOf(root, folder ?? "", name ?? "");
  if (type === undefined) return { status: 403 };
  if (file === undefined) return { status: 404 };
  return { status: 200, type, body: readFileSync(file) };
}

/**
 * What a request for `url` gets from the drafts the development server
 * serves under `<base>@dms-design/drafts/<mockup>/`, or undefined for a URL
 * outside it: `faces.css`, the `@font-face` rules of the draft's fonts, and
 * the files of its `brand/` and `fonts/`. A draft, a folder or a file reached
 * through a link is not served, nor a file of another type than a logo or a
 * font.
 */
export function draftAnswer(
  projectRoot: string,
  url: string,
  base: string,
): DraftAnswer | undefined {
  const prefix = `${base}${DRAFTS_PATH}`;
  const pathname = new URL(url, "http://localhost").pathname;
  return pathname.startsWith(prefix)
    ? answerOf(projectRoot, pathname.slice(prefix.length), base)
    : undefined;
}

/** Serves the mockups' drafts of the design system (see {@link draftAnswer}), so the editor and its previews draw the fonts and logos a draft holds. */
export function serveDesignDrafts(
  projectRoot: string,
  base: string,
): Connect.NextHandleFunction {
  return (request, response, next) => {
    const answer = draftAnswer(projectRoot, request.url ?? "/", base);
    if (answer === undefined) {
      next();
      return;
    }
    response.statusCode = answer.status;
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (answer.status !== 200) {
      response.end();
      return;
    }
    response.setHeader("Content-Type", answer.type);
    response.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; sandbox",
    );
    response.end(answer.body);
  };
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
