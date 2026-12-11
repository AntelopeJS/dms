import fs from "node:fs";
import path from "node:path";
import { designPath } from "../unit/builder/helpers/design-harness";

/** The project root the design fixture builds, which holds `design/`. */
export function fixtureRoot(): string {
  return path.dirname(designPath(""));
}

/** A `theme.json` whose brand is named `brand`, which compiles over the DMS default. */
export function themeText(brand: string): string {
  return `{ "brand": { "name": "${brand}" } }\n`;
}

export const LOGO = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>',
);
export const FONT = Buffer.from([0x77, 0x4f, 0x46, 0x32, 1, 2, 3, 4]);

/** Writes `bytes` at `file` under `directory`, making its folders. */
export function writeUnder(
  directory: string,
  file: string,
  bytes: string | Buffer,
): void {
  const target = path.join(directory, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
}

/** Every file under `directory`, by relative path, with its bytes as base64. */
export function filesUnder(directory: string): Map<string, string> {
  const files = new Map<string, string>();
  if (!fs.existsSync(directory)) return files;
  for (const entry of fs.readdirSync(directory, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!entry.isFile()) continue;
    const target = path.join(entry.parentPath, entry.name);
    files.set(
      path.relative(directory, target),
      fs.readFileSync(target).toString("base64"),
    );
  }
  return files;
}

/** The names of the blobs a design history keeps. */
export function blobNames(root: string, system: string): string[] {
  const directory = path.join(
    root,
    ".antelope",
    "design-history",
    system,
    "blobs",
  );
  return fs.existsSync(directory) ? fs.readdirSync(directory).sort() : [];
}

/** The text the file at `file` holds. */
export function readTextFile(file: string): string {
  return fs.readFileSync(file, "utf8");
}

/** Whether a folder exists at `directory`. */
export function folderExists(directory: string): boolean {
  return fs.existsSync(directory);
}

/** The names a folder holds, sorted. */
export function folderNames(directory: string): string[] {
  return fs.readdirSync(directory).sort();
}

/** Makes `directory` and its parents. */
export function makeFolder(directory: string): void {
  fs.mkdirSync(directory, { recursive: true });
}

/** Removes `directory` and what it holds. */
export function removeFolder(directory: string): void {
  fs.rmSync(directory, { recursive: true });
}
