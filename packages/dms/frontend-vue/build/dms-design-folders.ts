import { existsSync, lstatSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { type DesignSource, readDesign } from "@antelopejs/dms-design";
import type { Connect } from "vite";
import { fontFaces } from "./dms-design-faces.ts";

/**
 * A kind of folder the development server serves the logos and fonts of: the
 * folders it finds by `name` under `<base><path><name>/`.
 */
export interface ServedFolders {
  /** The URL path, after the base, that the folders are served under, with its closing `/`. */
  readonly path: string;
  /** The folder named `name`, when it is a folder of its own, reached through no link. */
  readonly folderOf: (name: string) => string | undefined;
}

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

/** What the development server answers a request for a file of a served folder. */
export type FolderAnswer =
  { status: 200; type: string; body: string | Buffer } | { status: 403 | 404 };

/** Whether `path` is a link, a dangling one included. */
export function isLink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function folderDesign(root: string): DesignSource | undefined {
  try {
    return readDesign(root);
  } catch {
    return undefined;
  }
}

function facesOf(root: string, url: string): FolderAnswer {
  const css = fontFaces(root, folderDesign(root), [], (name) =>
    fileOf(root, "fonts", name) === undefined
      ? { problem: "is not a font file of the folder" }
      : { file: `${url}fonts/${name}` },
  );
  return { status: 200, type: "text/css", body: css };
}

/** The file `name` of `folder` in the folder at `root`, when it is a file there and no link. */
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
  served: ServedFolders,
  path: string,
  base: string,
): FolderAnswer {
  const match = REQUEST.exec(path);
  if (match === null) return { status: 404 };
  const [, name = "", faces, folder, file] = match;
  const root = served.folderOf(name);
  if (root === undefined) return { status: 404 };
  if (faces !== undefined) {
    return facesOf(root, `${base}${served.path}${name}/`);
  }
  const type = CONTENT_TYPES.get(extname(file ?? "").toLowerCase());
  const found = fileOf(root, folder ?? "", file ?? "");
  if (type === undefined) return { status: 403 };
  if (found === undefined) return { status: 404 };
  return { status: 200, type, body: readFileSync(found) };
}

/**
 * What a request for `url` gets from the folders the development server
 * serves under `<base><path><name>/` for one of `served`, or undefined for a
 * URL outside them: `faces.css`, the `@font-face` rules of the folder's fonts,
 * and the files of its `brand/` and `fonts/`. A folder, a subfolder or a file
 * reached through a link is not served, nor a file of another type than a logo
 * or a font.
 */
export function folderAnswer(
  served: readonly ServedFolders[],
  url: string,
  base: string,
): FolderAnswer | undefined {
  const pathname = new URL(url, "http://localhost").pathname;
  for (const folders of served) {
    const prefix = `${base}${folders.path}`;
    if (pathname.startsWith(prefix)) {
      return answerOf(folders, pathname.slice(prefix.length), base);
    }
  }
  return undefined;
}

/** Serves the folders of `served` (see {@link folderAnswer}), so the editor and its previews draw the fonts and logos a design system holds. */
export function serveFolders(
  served: readonly ServedFolders[],
  base: string,
): Connect.NextHandleFunction {
  return (request, response, next) => {
    const answer = folderAnswer(served, request.url ?? "/", base);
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
