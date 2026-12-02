import { HOSTED_FONTS, type HostedFont } from "@antelopejs/dms-design";
import { OWNED_FONT_FILE } from "./design-fonts";
import type { CssDeclaration } from "./design-migration-css";

/** Where an earlier builder wrote the files of the fonts it hosted, in the layer's `public/`. */
export const LEGACY_FONT_DIRECTORY = "branding/fonts";

/** The `src` of an `@font-face` the earlier builder wrote: one WOFF2 file of its own name. */
const HOSTED_FACE_SOURCE =
  /^url\("\/branding\/fonts\/([^"/]+\.woff2)"\) format\("woff2"\)$/u;

/** A face of a font the earlier builder hosted: the font, and the file of the face. */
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

/** The hosted font an `@font-face` declares, when the earlier builder wrote it; undefined for one of the project's own. */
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

/** The files of a hosted font among `names`: its faces and its license, by the builder's names. */
export function fontFilesOf(
  font: HostedFont,
  names: Iterable<string>,
): string[] {
  const stem = `${font.packageName}-${font.version}-`;
  return [...names]
    .filter((name) => name.startsWith(stem) && OWNED_FONT_FILE.test(name))
    .sort();
}
