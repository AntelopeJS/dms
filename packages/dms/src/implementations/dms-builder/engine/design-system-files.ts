import fs from "node:fs";
import path from "node:path";
import { THEME_FILE } from "@antelopejs/dms-design";
import type {
  DesignDocument,
  DesignTokenFile,
  FileChange,
  OpResult,
} from "@antelopejs/interface-dms-builder";
import type { DesignPreview } from "./design-outputs";

export const VISION_FILE = "vision.md";

export const TOKEN_DIRECTORY = "tokens";

export const RESOLVER_FILE = `${TOKEN_DIRECTORY}/design.resolver.json`;

export const TOKEN_FILE_NAMES: Readonly<Record<DesignTokenFile, string>> = {
  base: "base.tokens.json",
  light: "light.tokens.json",
  dark: "dark.tokens.json",
};

export const TOKEN_FILES: readonly DesignTokenFile[] = [
  "base",
  "light",
  "dark",
];

export function tokenFilePath(file: DesignTokenFile): string {
  return `${TOKEN_DIRECTORY}/${TOKEN_FILE_NAMES[file]}`;
}

/** The files the builder writes a design system's values to, by path relative to its folder. */
export const LAYOUT_FILES = [
  THEME_FILE,
  VISION_FILE,
  RESOLVER_FILE,
  ...TOKEN_FILES.map(tokenFilePath),
];

/** The folder of a design system's logo files. */
export const BRAND_DIRECTORY = "brand";

/** The folder of a design system's font files. */
export const FONT_DIRECTORY = "fonts";

const ASSET_DIRECTORIES = [BRAND_DIRECTORY, FONT_DIRECTORY];

/** What the files of a design system compile to over the DMS default, nothing written, and their document when the builder reads their layout. */
export interface CompiledSystemFiles {
  preview: DesignPreview;
  document?: DesignDocument;
}

/** The relative paths of the logo and font files of a design directory, with `/` between their parts on every system; with `recursive`, those in the folders of `brand/` and `fonts/` too. */
export function assetFiles(directory: string, recursive = false): string[] {
  return ASSET_DIRECTORIES.flatMap((folder) => {
    const assets = path.join(directory, folder);
    if (!fs.existsSync(assets)) return [];
    return fs
      .readdirSync(assets, { recursive, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path
          .relative(directory, path.join(entry.parentPath, entry.name))
          .split(path.sep)
          .join("/"),
      );
  }).sort();
}

/**
 * Every file the builder owns in a design directory, by relative path. It
 * reads files alone and loads none of the engine, so a mockup save that keeps
 * its design version stays as light as before.
 */
export function builderFiles(directory: string): Map<string, Buffer> {
  return readFiles(directory, [...LAYOUT_FILES, ...assetFiles(directory)]);
}

/** Every file a copy of the design system in `directory` needs, by relative path: the builder's own, and the logos and fonts its author put in folders. */
export function copiedFiles(directory: string): Map<string, Buffer> {
  return readFiles(directory, [
    ...LAYOUT_FILES,
    ...assetFiles(directory, true),
  ]);
}

function readFiles(
  directory: string,
  names: readonly string[],
): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  for (const file of names) {
    const filePath = path.join(directory, file);
    if (fs.existsSync(filePath) && fs.lstatSync(filePath).isFile()) {
      files.set(file, fs.readFileSync(filePath));
    }
  }
  return files;
}

/**
 * What `files`, a design system's files by relative path, compile to over the
 * DMS default as if they stood in `directory`, in memory: `invalid_config`
 * when they do not compile.
 */
export async function compileSystemFiles(
  directory: string,
  files: ReadonlyMap<string, Buffer>,
): Promise<OpResult<CompiledSystemFiles>> {
  const [layout, outputs] = await Promise.all([
    import("./design-layout"),
    import("./design-outputs"),
  ]);
  const texts = new Map(
    layout.LAYOUT_FILES.flatMap((file) => {
      const bytes = files.get(file);
      return bytes === undefined
        ? []
        : [[file, bytes.toString("utf8")] as const];
    }),
  );
  const preview = outputs.previewTexts(texts);
  if (!preview.ok) return preview;
  const read = layout.readDocument({
    directory,
    texts,
    refused: undefined,
    version: layout.designVersion(texts),
  });
  return {
    ok: true,
    data: {
      preview: preview.data,
      ...(read.kind === "document" && { document: read.document }),
    },
    changes: [],
  };
}

/**
 * Writes the design system folder `directory` to hold exactly `files` among
 * the files the builder owns, in one batch, removes the folders that leaves
 * empty, and answers what changed.
 */
export async function mirrorSystemFiles(
  directory: string,
  files: ReadonlyMap<string, Buffer>,
): Promise<FileChange[]> {
  const { FileBatch } = await import("./file-batch");
  const { removeIfEmpty } = await import("./writable");
  const staged = new FileBatch();
  for (const file of builderFiles(directory).keys()) {
    if (!files.has(file)) staged.stageRemoval(path.join(directory, file));
  }
  for (const [file, bytes] of files) {
    staged.stageWrite(path.join(directory, file), bytes);
  }
  const changes = staged.flush();
  for (const folder of [TOKEN_DIRECTORY, ...ASSET_DIRECTORIES]) {
    removeIfEmpty(path.join(directory, folder));
  }
  removeIfEmpty(directory);
  return changes;
}

/** Each file of `files` under `brand/` as a `data:` URL of its image type, by its relative path. */
export async function logoDataUrls(
  files: ReadonlyMap<string, Buffer>,
): Promise<Record<string, string>> {
  const { logoContentType } = await import("./design-logo-files");
  return Object.fromEntries(
    [...files]
      .filter(([file]) => file.startsWith("brand/"))
      .map(([file, bytes]) => [
        file,
        `data:${logoContentType(file) ?? "application/octet-stream"};base64,${bytes.toString("base64")}`,
      ]),
  );
}
