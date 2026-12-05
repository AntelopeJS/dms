import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  type DesignIssue,
  type DesignSource,
  type FaceWeights,
  FONT_SUBSET_NAMES,
  FONT_SUBSETS,
  type FontSubset,
  googleFontFace,
  HOSTED_FONTS,
  leadingFontFamilies,
} from "@antelopejs/dms-design";

const FONT_STYLES = ["normal", "italic"] as const;
type FontStyle = (typeof FONT_STYLES)[number];

/** Where a file of a design directory is served, or why it is not. */
export type Served = { readonly file: string } | { readonly problem: string };

function fontFace(
  family: string,
  [from, to]: FaceWeights,
  style: FontStyle,
  subset: FontSubset,
  file: string,
): string {
  return [
    "@font-face {",
    `  font-family: "${family}";`,
    `  font-style: ${style};`,
    `  font-weight: ${from === to ? from : `${from} ${to}`};`,
    "  font-display: swap;",
    `  src: url("${file}") format("woff2");`,
    `  unicode-range: ${FONT_SUBSETS[subset]};`,
    "}",
  ].join("\n");
}

interface FaceFile {
  readonly family: string;
  readonly weights: FaceWeights;
  readonly style: FontStyle;
  readonly subset: FontSubset;
  readonly name: string;
}

function hostedFaceFiles(present: ReadonlySet<string>): FaceFile[] {
  return HOSTED_FONTS.flatMap((font) =>
    FONT_STYLES.filter((style) => style === "normal" || font.italic).flatMap(
      (style) =>
        FONT_SUBSET_NAMES.map((subset) => ({
          family: font.family,
          weights: font.weights,
          style,
          subset,
          name: `${font.packageName}-${font.version}-${subset}-wght-${style}.woff2`,
        })).filter(({ name }) => present.has(name)),
    ),
  );
}

function googleFaceFiles(
  present: ReadonlySet<string>,
  project: DesignSource | undefined,
): FaceFile[] {
  const families = new Map(
    leadingFontFamilies(project).map(({ family }) => [
      family.toLowerCase(),
      family,
    ]),
  );
  return [...families.values()].flatMap((family) =>
    [...present].sort().flatMap((name) => {
      const face = googleFontFace(family, name);
      return face === undefined
        ? []
        : [{ family, ...face, style: "normal" as const, name }];
    }),
  );
}

/**
 * The `@font-face` rules of the hosted and Google fonts in `root`'s
 * `fonts/` that `project` uses, each file at the URL `served` gives it; a
 * file it refuses is listed in `issues` instead.
 */
export function fontFaces(
  root: string,
  project: DesignSource | undefined,
  issues: DesignIssue[],
  served: (name: string) => Served,
): string {
  const directory = join(root, "fonts");
  if (!existsSync(directory)) return "";
  const present = new Set(readdirSync(directory));
  const rules = [
    ...hostedFaceFiles(present),
    ...googleFaceFiles(present, project),
  ].flatMap(({ family, weights, style, subset, name }) => {
    const file = served(name);
    if ("file" in file) {
      return [fontFace(family, weights, style, subset, file.file)];
    }
    issues.push({ file: `fonts/${name}`, message: file.problem });
    return [];
  });
  return rules.length === 0 ? "" : `${rules.join("\n\n")}\n`;
}
