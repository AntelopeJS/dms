import fs from "node:fs";
import path from "node:path";
import { HOSTED_FONTS, type HostedFont } from "@antelopejs/dms-design";
import { OWNED_FONT_FILE, ownedFontFileProblem } from "./design-fonts";
import { readFileInside } from "./design-logos";
import type { CssDeclaration } from "./design-migration-css";

export const LEGACY_FONT_DIRECTORY = "branding/fonts";

const HOSTED_FACE_SOURCE =
  /^url\("\/branding\/fonts\/([^"/]+\.woff2)"\) format\("woff2"\)$/u;

export interface HostedFace {
  readonly font: HostedFont;
  readonly fontFile: string;
}

function unquoted(text: string): string {
  const quote = text[0];
  return (quote === '"' || quote === "'") && text.endsWith(quote)
    ? text.slice(1, -1)
    : text;
}

export function hostedFace(
  declarations: readonly CssDeclaration[],
): HostedFace | undefined {
  const source = declarations.find(
    (declaration) => declaration.property === "src",
  )?.value;
  const family = declarations.find(
    (declaration) => declaration.property === "font-family",
  )?.value;
  const fontFile =
    source === undefined ? undefined : HOSTED_FACE_SOURCE.exec(source)?.[1];
  if (
    fontFile === undefined ||
    family === undefined ||
    !OWNED_FONT_FILE.test(fontFile)
  )
    return undefined;
  const name = unquoted(family).toLowerCase();
  const font = HOSTED_FONTS.find(
    (hosted) => hosted.family.toLowerCase() === name,
  );
  return font !== undefined &&
    fontFile.startsWith(`${font.packageName}-${font.version}-`)
    ? { font, fontFile }
    : undefined;
}

export function fontFilesOf(
  font: HostedFont,
  names: Iterable<string>,
): string[] {
  const stem = `${font.packageName}-${font.version}-`;
  return [...names]
    .filter((name) => name.startsWith(stem) && OWNED_FONT_FILE.test(name))
    .sort();
}

export type LegacyFontFile =
  | { readonly bytes: Buffer }
  | { readonly problem: string };

function legacyFontFile(publicDirectory: string, name: string): LegacyFontFile {
  const bytes = readFileInside(
    publicDirectory,
    path.join(LEGACY_FONT_DIRECTORY, name),
  );
  if (bytes === undefined) {
    return { problem: "is not a file inside public/ by its real path" };
  }
  const problem = ownedFontFileProblem(name, bytes);
  return problem === undefined ? { bytes } : { problem };
}

export function readLegacyFontFiles(
  publicDirectory: string,
): ReadonlyMap<string, LegacyFontFile> {
  const directory = path.join(publicDirectory, LEGACY_FONT_DIRECTORY);
  const names = fs.statSync(directory, { throwIfNoEntry: false })?.isDirectory()
    ? fs.readdirSync(directory).filter((name) => OWNED_FONT_FILE.test(name))
    : [];
  return new Map(
    names.map((name) => [name, legacyFontFile(publicDirectory, name)]),
  );
}
