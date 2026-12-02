import { parseCssColor } from "../css-color";
import type {
  CubicBezierValue,
  DimensionValue,
  DurationValue,
  ShadowLayer,
} from "../token-values";

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/iu;
const LENGTH = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(px|rem)?$/iu;
const DURATION = /^([+-]?(?:\d+\.?\d*|\.\d+))(ms|s)$/iu;

/** Splits text on a separator outside parentheses and quotes. */
export function splitTopLevel(text: string, separator: RegExp): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (const character of text) {
    if (quote !== "") {
      if (character === quote) quote = "";
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === "(") {
      depth++;
    } else if (character === ")") {
      depth--;
    } else if (depth === 0 && separator.test(character)) {
      if (current.trim() !== "") parts.push(current.trim());
      current = "";
      continue;
    }
    current += character;
  }
  if (current.trim() !== "") parts.push(current.trim());
  return parts;
}

/** A number written alone, such as `1.5`. */
export function parseNumber(text: string): number | undefined {
  const trimmed = text.trim();
  return NUMBER.test(trimmed) ? Number(trimmed) : undefined;
}

/** A length in `px` or `rem`; a bare `0` reads as `0px`. */
export function parseLength(text: string): DimensionValue | undefined {
  const match = LENGTH.exec(text.trim());
  if (match === null) return undefined;
  const [, number = "", unit] = match;
  const value = Number(number);
  if (unit === undefined)
    return value === 0 ? { value: 0, unit: "px" } : undefined;
  return { value, unit: unit.toLowerCase() === "rem" ? "rem" : "px" };
}

/** A time in `ms` or `s`. */
export function parseDuration(text: string): DurationValue | undefined {
  const match = DURATION.exec(text.trim());
  if (match === null) return undefined;
  const [, number = "", unit = ""] = match;
  return {
    value: Number(number),
    unit: unit.toLowerCase() === "s" ? "s" : "ms",
  };
}

const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
]);

/** The note on a font stack the import ended with a generic family. */
export const FALLBACK_NOTE =
  "a generic family added after the imported fonts, which arrive without their files";

/**
 * The font stack with a generic family at its end, `monospace` for a mono
 * font and `sans-serif` otherwise, when it has none: an imported font arrives
 * without its files, and without a generic family the browser shows serif.
 */
export function withGenericFamily(families: readonly string[]): string[] {
  if (families.some((family) => GENERIC_FAMILIES.has(family.toLowerCase())))
    return [...families];
  const mono = families.some((family) => /mono|code/iu.test(family));
  return [...families, mono ? "monospace" : "sans-serif"];
}

/** A font stack: the families of a comma list, quotes removed. */
export function parseFamilies(text: string): string[] | undefined {
  const families = splitTopLevel(text, /,/u).map((family) =>
    family.replace(/^(["'])(.*)\1$/u, "$2").trim(),
  );
  return families.length > 0 && families.every((family) => family !== "")
    ? families
    : undefined;
}

/** `cubic-bezier(x1, y1, x2, y2)`, with both x in [0, 1]. */
export function parseCubicBezier(text: string): CubicBezierValue | undefined {
  const body = /^cubic-bezier\(([^()]*)\)$/iu.exec(text.trim())?.[1];
  const points = body?.split(",").map((part) => parseNumber(part));
  if (points?.length !== 4) return undefined;
  const [x1, y1, x2, y2] = points;
  if (
    x1 === undefined ||
    y1 === undefined ||
    x2 === undefined ||
    y2 === undefined
  )
    return undefined;
  return x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1
    ? [x1, y1, x2, y2]
    : undefined;
}

function shadowLayer(text: string): ShadowLayer | undefined {
  const parts = splitTopLevel(text, /\s/u);
  const inset = parts.some((part) => part.toLowerCase() === "inset");
  const lengths: DimensionValue[] = [];
  let color: ShadowLayer["color"] | undefined;
  for (const part of parts) {
    if (part.toLowerCase() === "inset") continue;
    const length = parseLength(part);
    if (length !== undefined) {
      lengths.push(length);
      continue;
    }
    if (color !== undefined) return undefined;
    color = parseCssColor(part);
    if (color === undefined) return undefined;
  }
  const [offsetX, offsetY, blur, spread] = lengths;
  if (color === undefined || offsetX === undefined || offsetY === undefined)
    return undefined;
  if (lengths.length > 4) return undefined;
  const none: DimensionValue = { value: 0, unit: "px" };
  return {
    color,
    offsetX,
    offsetY,
    blur: blur ?? none,
    spread: spread ?? none,
    inset,
  };
}

/** A `box-shadow` value: comma-separated layers, each with a color. */
export function parseShadow(text: string): ShadowLayer[] | undefined {
  const layers = splitTopLevel(text, /,/u).map(shadowLayer);
  return layers.length > 0 && layers.every((layer) => layer !== undefined)
    ? layers.filter((layer) => layer !== undefined)
    : undefined;
}
