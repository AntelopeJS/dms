import { isKeywordFamily } from "./css-values";
import type { FontSubset } from "./hosted-fonts";
import type { DesignSource } from "./read-design";

/** The leading family of a `fontFamily` token, by the token's path. */
export interface LeadingFontFamily {
  readonly path: string;
  readonly family: string;
}

/**
 * The family each literal `fontFamily` token of a design system names first,
 * the font it asks devices to show; a stack that starts with a generic family
 * or a system font name asks for none.
 */
export function leadingFontFamilies(
  source: DesignSource | undefined,
): LeadingFontFamily[] {
  return (source?.layers ?? []).flatMap((layer) =>
    layer.tokens.flatMap(({ path, value }) => {
      if (value.kind !== "literal" || value.type !== "fontFamily") return [];
      const [family] = value.literal;
      return family === undefined || isKeywordFamily(family)
        ? []
        : [{ path, family }];
    }),
  );
}

const FAMILY_NAME = /^[A-Za-z0-9]+(?: [A-Za-z0-9]+)*$/u;
const FAMILY_NAME_MAX_LENGTH = 64;

/** Whether a name can be a Google Fonts family: words of ASCII letters and digits, separated by single spaces, at most 64 characters. */
export function isGoogleFontFamilyName(family: string): boolean {
  return family.length <= FAMILY_NAME_MAX_LENGTH && FAMILY_NAME.test(family);
}

/** The weights of a face file: one weight, or the span a variable file covers. */
export type FaceWeights = readonly [number, number];

/** A face file of a Google Fonts family in `design/fonts/`: one subset, upright, one weight or a span. */
export interface GoogleFontFace {
  readonly subset: FontSubset;
  readonly weights: FaceWeights;
}

const FACE_SUFFIX = /^(latin|latin-ext)-(\d{3})(?:-(\d{3}))?-normal\.woff2$/u;

/** The file name stem of a Google Fonts family in `design/fonts/`: `Playfair Display` is `playfair-display`. */
export function googleFontSlug(family: string): string {
  return family.toLowerCase().replaceAll(" ", "-");
}

/** `<slug>-<subset>-<weight>-normal.woff2`, or `<slug>-<subset>-<from>-<to>-normal.woff2` for a variable file. */
export function googleFontFileName(
  family: string,
  { subset, weights: [from, to] }: GoogleFontFace,
): string {
  const span = from === to ? `${from}` : `${from}-${to}`;
  return `${googleFontSlug(family)}-${subset}-${span}-normal.woff2`;
}

/** The license file that comes with a Google Fonts family: `<slug>-OFL.txt`. */
export function googleFontLicenseName(family: string): string {
  return `${googleFontSlug(family)}-OFL.txt`;
}

/** The face a file of `design/fonts/` holds for the family, or undefined when the file is not one of its faces. */
export function googleFontFace(
  family: string,
  fileName: string,
): GoogleFontFace | undefined {
  const prefix = `${googleFontSlug(family)}-`;
  if (!fileName.startsWith(prefix)) return undefined;
  const match = FACE_SUFFIX.exec(fileName.slice(prefix.length));
  const [, subset, from, to] = match ?? [];
  if (subset === undefined || from === undefined) return undefined;
  return {
    subset: subset === "latin" ? "latin" : "latin-ext",
    weights: [Number(from), Number(to ?? from)],
  };
}
