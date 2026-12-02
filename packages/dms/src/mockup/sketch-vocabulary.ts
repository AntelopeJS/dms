import path from "node:path";
import {
  type CompiledDesign,
  compileDesign,
  DesignError,
  dmsDefaultDesign,
  readDesign,
  SKETCH_ALIASES,
} from "@antelopejs/dms-design";
import { resolveProjectRoot } from "../implementations/dms-builder/engine/project";
import type { MockupIssue } from "./model";
import type { SketchDrawn } from "./sketch";
import { type CssText, markupCss } from "./sketch-html";
import { type CSSToken, cssTokenizer } from "./sketch-tokens";

const {
  isTokenCloseCurly,
  isTokenCloseParen,
  isTokenColon,
  isTokenFunction,
  isTokenHash,
  isTokenIdent,
  isTokenOpenCurly,
  isTokenOpenParen,
  isTokenSemicolon,
  isTokenWhiteSpaceOrComment,
  tokenize,
} = cssTokenizer;

const DESIGN_DIRECTORY = "design";
const HEX_COLOR = /^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const COLOR_FUNCTIONS: ReadonlySet<string> = new Set([
  "rgb",
  "rgba",
  "hsl",
  "hsla",
]);
const RESOLVED_HEX = /^#[\da-f]{6}$/i;
const NUXT_UI_PREFIX = "--ui-";
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?(%|deg|grad|rad|turn)?/gi;

/**
 * What a sketch may read from the dashboard: the public variables of the
 * project's design system, the `--sketch-*` aliases of older sketches, and
 * the light value of every variable the dashboard resolves, public or not,
 * by which a variable or a colour the sketch writes finds its nearest public
 * variable.
 */
export interface SketchVocabulary {
  readonly variables: ReadonlySet<string>;
  readonly aliases: ReadonlyMap<string, string>;
  readonly values: ReadonlyMap<string, string>;
}

function vocabularyOf(compiled: CompiledDesign): SketchVocabulary {
  return {
    variables: new Set(compiled.publicVariables.map(({ name }) => name)),
    aliases: SKETCH_ALIASES,
    values: new Map(Object.entries(compiled.resolved.light)),
  };
}

/**
 * The vocabulary of the design system the dashboard of `projectRoot` shows:
 * the DMS default with the project's `design/` over it, or the DMS default
 * alone while `design/` holds a problem, which the dashboard reports itself.
 */
export function sketchVocabulary(
  projectRoot: string = resolveProjectRoot(),
): SketchVocabulary {
  const dms = dmsDefaultDesign();
  try {
    const project = readDesign(path.join(projectRoot, DESIGN_DIRECTORY));
    return vocabularyOf(
      compileDesign(
        project === undefined ? dms.sources : [...dms.sources, project],
        dms,
      ),
    );
  } catch (error) {
    if (!(error instanceof DesignError)) throw error;
    return vocabularyOf(compileDesign(dms.sources, dms));
  }
}

type Rgb = readonly [number, number, number];
type Oklab = readonly [number, number, number];

function linear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function oklab([red, green, blue]: Rgb): Oklab {
  const r = linear(red);
  const g = linear(green);
  const b = linear(blue);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function hexRgb(hex: string): Rgb {
  const short = hex.length <= 4;
  const channel = (index: number): number =>
    Number.parseInt(
      short ? hex.charAt(index).repeat(2) : hex.slice(index * 2, index * 2 + 2),
      16,
    );
  return [channel(0), channel(1), channel(2)];
}

function hslRgb(hue: number, saturation: number, lightness: number): Rgb {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const channel = (shift: number): number => {
    const k = (shift + hue / 30) % 12;
    return (
      255 * (lightness - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
    );
  };
  return [channel(0), channel(8), channel(4)];
}

const HUE_DEGREES: ReadonlyMap<string, number> = new Map([
  ["", 1],
  ["deg", 1],
  ["grad", 0.9],
  ["rad", 180 / Math.PI],
  ["turn", 360],
]);

/** The sRGB channels of a literal colour a sketch writes, or undefined when it reads none it can compare. */
function literalRgb(literal: string): Rgb | undefined {
  if (literal.startsWith("#")) return hexRgb(literal.slice(1));
  const name = literal.slice(0, literal.indexOf("(")).toLowerCase();
  const numbers = [...literal.matchAll(NUMBER)].map((match) => ({
    value: Number(match[0].replace(/[a-z%]+$/i, "")),
    unit: (match[1] ?? "").toLowerCase(),
  }));
  const [first, second, third] = numbers;
  if (first === undefined || second === undefined || third === undefined) {
    return undefined;
  }
  if (name.startsWith("rgb")) {
    const channel = ({ value, unit }: { value: number; unit: string }) =>
      unit === "%" ? (value * 255) / 100 : value;
    return [channel(first), channel(second), channel(third)];
  }
  const degrees = HUE_DEGREES.get(first.unit);
  if (degrees === undefined) return undefined;
  return hslRgb(
    (((first.value * degrees) % 360) + 360) % 360,
    second.value / 100,
    third.value / 100,
  );
}

function distance(left: Oklab, right: Oklab): number {
  return Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2]);
}

/** The public variable whose light value is the opaque colour nearest to `rgb`, a Nuxt UI one on a tie. */
function nearestColor(
  rgb: Rgb,
  vocabulary: SketchVocabulary,
): string | undefined {
  const target = oklab(rgb);
  let nearest: { name: string; distance: number } | undefined;
  for (const name of vocabulary.variables) {
    const value = vocabulary.values.get(name);
    if (value === undefined || !RESOLVED_HEX.test(value)) continue;
    const away = distance(target, oklab(hexRgb(value.slice(1))));
    if (
      nearest === undefined ||
      away < nearest.distance ||
      (away === nearest.distance &&
        name.startsWith(NUXT_UI_PREFIX) &&
        !nearest.name.startsWith(NUXT_UI_PREFIX))
    ) {
      nearest = { name, distance: away };
    }
  }
  return nearest?.name;
}

function editDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 0; row < left.length; row += 1) {
    const current = [row + 1];
    for (let column = 0; column < right.length; column += 1) {
      const replaced = left.charAt(row) === right.charAt(column) ? 0 : 1;
      current.push(
        Math.min(
          (previous[column + 1] ?? 0) + 1,
          (current[column] ?? 0) + 1,
          (previous[column] ?? 0) + replaced,
        ),
      );
    }
    previous = current;
  }
  return previous[right.length] ?? 0;
}

function nearestName(name: string, vocabulary: SketchVocabulary): string {
  let nearest = { name: "", distance: Number.POSITIVE_INFINITY };
  for (const candidate of vocabulary.variables) {
    const away = editDistance(name, candidate);
    if (away < nearest.distance) nearest = { name: candidate, distance: away };
  }
  return nearest.name;
}

/** What the CSS of a sketch reads, declares and writes as a literal colour. */
interface CssUse {
  readonly read: Set<string>;
  readonly declared: Set<string>;
  readonly literals: Set<string>;
}

function significant(tokens: readonly CSSToken[], from: number): number {
  let at = from;
  while (at < tokens.length && isTokenWhiteSpaceOrComment(tokens[at])) {
    at += 1;
  }
  return at;
}

/** The index past the parenthesis that closes the function or block opened at `open`. */
function closing(tokens: readonly CSSToken[], open: number): number {
  let depth = 0;
  for (let at = open; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (isTokenFunction(token) || isTokenOpenParen(token)) depth += 1;
    if (isTokenCloseParen(token)) depth -= 1;
    if (depth === 0) return at + 1;
  }
  return tokens.length;
}

/**
 * Reads the function opened at `at` into `use`: the variable a `var()`
 * reads, or the literal colour an `rgb()` or `hsl()` with no function inside
 * writes in a value. Answers the index of the last token it read.
 */
function readFunction(
  tokens: readonly CSSToken[],
  at: number,
  inValue: boolean,
  use: CssUse,
): number {
  const opening = tokens[at];
  const name = isTokenFunction(opening) ? opening[4].value.toLowerCase() : "";
  if (name === "var") {
    const variable = tokens[significant(tokens, at + 1)];
    if (isTokenIdent(variable) && variable[4].value.startsWith("--")) {
      use.read.add(variable[4].value);
    }
    return at;
  }
  if (!inValue || !COLOR_FUNCTIONS.has(name)) return at;
  const end = closing(tokens, at);
  const inside = tokens.slice(at, end);
  if (inside.slice(1).some((part) => isTokenFunction(part))) return at;
  use.literals.add(inside.map((part) => part[1]).join(""));
  return end - 1;
}

/**
 * Reads `text` into `use`: each `var()` it reads, each custom property it
 * declares, and each hex, `rgb()` or `hsl()` colour it writes in a value
 * with no `var()` in it. A sheet's values are what follows a property and its
 * colon inside a block; a `style` attribute holds declarations, and a
 * presentation attribute one value.
 */
function readCss({ kind, css }: CssText, use: CssUse): void {
  const tokens = tokenize({ css });
  let depth = kind === "sheet" ? 0 : 1;
  let inValue = kind === "value";
  let startsDeclaration = kind === "declarations";
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at];
    if (isTokenWhiteSpaceOrComment(token)) continue;
    const opensDeclaration = startsDeclaration;
    startsDeclaration = false;
    if (isTokenOpenCurly(token)) {
      depth += 1;
      inValue = false;
      startsDeclaration = true;
    } else if (isTokenCloseCurly(token) || isTokenSemicolon(token)) {
      if (isTokenCloseCurly(token)) depth -= 1;
      inValue = false;
      startsDeclaration = depth > 0;
    } else if (opensDeclaration && depth > 0 && isTokenIdent(token)) {
      const next = significant(tokens, at + 1);
      if (isTokenColon(tokens[next])) {
        const name = token[4].value;
        if (name.startsWith("--")) use.declared.add(name);
        inValue = true;
        at = next;
      }
    } else if (isTokenFunction(token)) {
      at = readFunction(tokens, at, inValue, use);
    } else if (
      inValue &&
      isTokenHash(token) &&
      HEX_COLOR.test(token[4].value)
    ) {
      use.literals.add(`#${token[4].value}`);
    }
  }
}

function emptyUse(): CssUse {
  return { read: new Set(), declared: new Set(), literals: new Set() };
}

function variableFinding(
  name: string,
  vocabulary: SketchVocabulary,
): string | undefined {
  if (vocabulary.variables.has(name)) return undefined;
  const alias = vocabulary.aliases.get(name);
  if (alias !== undefined) {
    return `var(${name}) is an alias kept for older sketches: write var(${alias})`;
  }
  const unreceived = `var(${name}) is not a public variable, so the sketch's frame does not receive it`;
  const value = vocabulary.values.get(name);
  const nearest =
    value !== undefined && RESOLVED_HEX.test(value)
      ? nearestColor(hexRgb(value.slice(1)), vocabulary)
      : undefined;
  return nearest === undefined
    ? `${unreceived}: the nearest public name is ${nearestName(name, vocabulary)}`
    : `${unreceived}: write var(${nearest}), the public colour nearest to its value`;
}

function literalFinding(literal: string, vocabulary: SketchVocabulary): string {
  const rgb = literalRgb(literal);
  const nearest = rgb === undefined ? undefined : nearestColor(rgb, vocabulary);
  const fixed = `${literal} is a literal colour, so it follows neither dark mode nor the project's design system`;
  return nearest === undefined
    ? `${fixed}: write a public colour variable`
    : `${fixed}: write var(${nearest}), the public colour nearest to it`;
}

/** A sketch's markup or style sheet, and the spec pointer that holds it. */
export interface SketchField {
  readonly at: string;
  readonly css: readonly CssText[];
}

/**
 * The warnings of a sketch's fields against `vocabulary`: a variable it
 * reads that is not public, with the public one to write, and a literal
 * colour, with the nearest public colour (D32). A custom property the sketch
 * declares itself is its own. The sketch is drawn anyway.
 */
export function vocabularyWarnings(
  fields: readonly SketchField[],
  vocabulary: SketchVocabulary,
): MockupIssue[] {
  const uses = fields.map((field) => {
    const use = emptyUse();
    for (const text of field.css) readCss(text, use);
    return { at: field.at, use };
  });
  const declared = new Set(uses.flatMap(({ use }) => [...use.declared]));
  return uses.flatMap(({ at, use }) => [
    ...[...use.read]
      .filter((name) => !declared.has(name))
      .flatMap((name) => {
        const message = variableFinding(name, vocabulary);
        return message === undefined ? [] : [{ path: at, message }];
      }),
    ...[...use.literals].map((literal) => ({
      path: at,
      message: literalFinding(literal, vocabulary),
    })),
  ]);
}

/** The fields of a checked sketch: the CSS its markup at `htmlAt` holds, and its style sheet at `cssAt`. */
export function sketchFields(
  sketch: { readonly html: string; readonly css?: string },
  htmlAt: string,
  cssAt: string,
): SketchField[] {
  return [
    { at: htmlAt, css: markupCss(sketch.html) },
    ...(sketch.css === undefined
      ? []
      : [{ at: cssAt, css: [{ kind: "sheet" as const, css: sketch.css }] }]),
  ];
}

/** Warns, in `warnings`, of each variable or literal colour a drawn sketch writes outside `vocabulary`. */
export function vocabularyReader({
  warnings,
  vocabulary,
}: {
  readonly warnings: MockupIssue[];
  readonly vocabulary: SketchVocabulary;
}): SketchDrawn {
  return (sketch, htmlAt, cssAt) => {
    warnings.push(
      ...vocabularyWarnings(sketchFields(sketch, htmlAt, cssAt), vocabulary),
    );
  };
}
