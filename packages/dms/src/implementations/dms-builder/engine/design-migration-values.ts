import {
  type CSSToken,
  isTokenComma,
  isTokenComment,
  isTokenDelim,
  isTokenDimension,
  isTokenFunction,
  isTokenHash,
  isTokenIdent,
  isTokenNumber,
  isTokenOpenParen,
  isTokenCloseParen,
  isTokenPercentage,
  isTokenString,
  isTokenWhitespace,
} from "@csstools/css-tokenizer";
import type { TokenType } from "@antelopejs/dms-design";
import type {
  DesignJson,
  DesignJsonObject,
} from "@antelopejs/interface-dms-builder";
import { cssTokens } from "./design-migration-css";

/** A CSS value read as the `$value` of a DTCG token of its type. */
export interface TokenValue {
  readonly type: TokenType;
  readonly value: DesignJson;
}

/** A value read as a token, or why it is not one. */
export type ValueReading = TokenValue | { readonly reason: string };

/** One component value: a token, or a function with everything up to its `)`. */
type Part = readonly CSSToken[];

/** The functions whose value is a constant the token types hold. */
const VALUE_FUNCTIONS = new Set([
  "rgb",
  "rgba",
  "hsl",
  "hsla",
  "oklch",
  "oklab",
  "cubic-bezier",
]);

const SIX_DECIMALS = 1_000_000;

function rounded(value: number): number {
  return Math.round(value * SIX_DECIMALS) / SIX_DECIMALS;
}

function functionName(token: CSSToken): string | undefined {
  return isTokenFunction(token) ? token[4].value.toLowerCase() : undefined;
}

/**
 * Whether the value computes from something else (`var()`, `calc()`,
 * `color-mix()`, any function but a color or an easing curve): a formula,
 * which a design system leaves to the DMS (D27).
 */
export function isFormula(text: string): boolean {
  return cssTokens(text).some((token) => {
    const name = functionName(token);
    return name !== undefined && !VALUE_FUNCTIONS.has(name);
  });
}

/** The value split at its top-level commas, each group into its component values. */
function groups(text: string): Part[][] {
  const result: Part[][] = [[]];
  let part: CSSToken[] = [];
  let depth = 0;
  const close = (): void => {
    if (part.length > 0) result.at(-1)?.push(part);
    part = [];
  };
  for (const token of cssTokens(text)) {
    if (isTokenComment(token)) continue;
    if (depth === 0 && isTokenWhitespace(token)) {
      close();
      continue;
    }
    if (depth === 0 && isTokenComma(token)) {
      close();
      result.push([]);
      continue;
    }
    if (isTokenFunction(token) || isTokenOpenParen(token)) depth += 1;
    if (isTokenCloseParen(token)) depth -= 1;
    part.push(token);
  }
  close();
  return result;
}

function onlyPart(text: string): Part | undefined {
  const all = groups(text);
  const [first] = all;
  return all.length === 1 && first?.length === 1 ? first[0] : undefined;
}

/** A number, a percentage or a dimension with its unit, as the arguments of a function read them. */
interface Numeric {
  readonly value: number;
  /** `""` for a number, `%` for a percentage, else the dimension's unit in lower case. */
  readonly unit: string;
}

function numeric(token: CSSToken): Numeric | undefined {
  if (isTokenNumber(token)) return { value: token[4].value, unit: "" };
  if (isTokenPercentage(token)) return { value: token[4].value, unit: "%" };
  if (isTokenDimension(token)) {
    return { value: token[4].value, unit: token[4].unit.toLowerCase() };
  }
  return undefined;
}

/** The arguments of a function part, and its alpha after a `/` or as the fourth of a comma list. */
function functionArguments(
  part: Part,
): { channels: Numeric[]; alpha: Numeric | undefined } | undefined {
  const values: Numeric[] = [];
  let slash = -1;
  for (const token of part.slice(1, -1)) {
    if (
      isTokenWhitespace(token) ||
      isTokenComment(token) ||
      isTokenComma(token)
    )
      continue;
    if (isTokenDelim(token) && token[4].value === "/") {
      slash = values.length;
      continue;
    }
    const value = numeric(token);
    if (value === undefined) return undefined;
    values.push(value);
  }
  if (slash >= 0) {
    return slash === 3 && values.length === 4
      ? { channels: values.slice(0, 3), alpha: values[3] }
      : undefined;
  }
  if (values.length === 3) return { channels: values, alpha: undefined };
  return values.length === 4
    ? { channels: values.slice(0, 3), alpha: values[3] }
    : undefined;
}

function unitInterval(value: Numeric, percentScale = 100): number | undefined {
  if (value.unit === "%") return value.value / percentScale;
  return value.unit === "" ? value.value : undefined;
}

/** A hue in degrees, turned into [0, 360) only when it lies outside, so a hue as written keeps its digits. */
function hue(value: Numeric): number | undefined {
  if (value.unit !== "" && value.unit !== "deg") return undefined;
  const degrees = value.value;
  return degrees >= 0 && degrees < 360
    ? degrees
    : ((degrees % 360) + 360) % 360;
}

/** A percentage of `hsl()`, written with `%` or as a bare number. */
function percent(value: Numeric): number | undefined {
  return value.unit === "%" || value.unit === "" ? value.value : undefined;
}

/** An `rgb()` channel in [0, 1]: a number out of 255, or a percentage. */
function rgbChannel(value: Numeric): number | undefined {
  if (value.unit === "%") return value.value / 100;
  return value.unit === "" ? value.value / 255 : undefined;
}

function hexDigits(component: number): string {
  return Math.round(component * 255)
    .toString(16)
    .padStart(2, "0");
}

/** A DTCG color, its alpha written only when the color is translucent. */
function color(
  colorSpace: string,
  components: readonly number[],
  alpha: number,
): DesignJsonObject {
  const value: DesignJsonObject = { colorSpace, components: [...components] };
  if (alpha !== 1) value.alpha = alpha;
  return value;
}

function srgb(
  red: number,
  green: number,
  blue: number,
  alpha: number,
): DesignJsonObject | undefined {
  const components = [red, green, blue];
  if (
    components.some((channel) => channel < 0 || channel > 1) ||
    alpha < 0 ||
    alpha > 1
  ) {
    return undefined;
  }
  const exact = components.map(rounded);
  const value = color("srgb", exact, rounded(alpha));
  value.hex = `#${exact.map(hexDigits).join("")}`;
  return value;
}

function hexColor(digits: string): DesignJsonObject | undefined {
  if (!/^(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/iu.test(digits))
    return undefined;
  const full = digits.length <= 4 ? digits.replaceAll(/./gu, "$&$&") : digits;
  const [red = 0, green = 0, blue = 0, alpha = 255] = [0, 2, 4, 6]
    .filter((index) => index < full.length)
    .map((index) => Number.parseInt(full.slice(index, index + 2), 16));
  return srgb(red / 255, green / 255, blue / 255, alpha / 255);
}

const NAMED_COLORS = new Map<string, string>([
  ["black", "000000"],
  ["white", "ffffff"],
  ["transparent", "00000000"],
]);

function alphaOf(value: Numeric | undefined): number | undefined {
  return value === undefined ? 1 : unitInterval(value);
}

type ColorReader = (
  channels: Numeric[],
  alpha: number,
) => DesignJsonObject | undefined;

const COLOR_FUNCTIONS: ReadonlyMap<string, ColorReader> = new Map<
  string,
  ColorReader
>([
  [
    "rgb",
    ([r, g, b], alpha) => {
      const red = r === undefined ? undefined : rgbChannel(r);
      const green = g === undefined ? undefined : rgbChannel(g);
      const blue = b === undefined ? undefined : rgbChannel(b);
      return red === undefined || green === undefined || blue === undefined
        ? undefined
        : srgb(red, green, blue, alpha);
    },
  ],
  [
    "hsl",
    ([h, s, l], alpha) => {
      const angle = h === undefined ? undefined : hue(h);
      const saturation = s === undefined ? undefined : percent(s);
      const lightness = l === undefined ? undefined : percent(l);
      if (
        angle === undefined ||
        saturation === undefined ||
        lightness === undefined
      )
        return undefined;
      return color("hsl", [angle, saturation, lightness], alpha);
    },
  ],
  [
    "oklch",
    ([l, c, h], alpha) => {
      const lightness = l === undefined ? undefined : unitInterval(l);
      const chroma = c === undefined ? undefined : unitInterval(c, 250);
      const angle = h === undefined ? undefined : hue(h);
      if (
        lightness === undefined ||
        chroma === undefined ||
        angle === undefined
      )
        return undefined;
      return color("oklch", [lightness, chroma, angle], alpha);
    },
  ],
  [
    "oklab",
    ([l, a, b], alpha) => {
      const lightness = l === undefined ? undefined : unitInterval(l);
      const green = a === undefined ? undefined : unitInterval(a, 250);
      const blue = b === undefined ? undefined : unitInterval(b, 250);
      if (lightness === undefined || green === undefined || blue === undefined)
        return undefined;
      return color("oklab", [lightness, green, blue], alpha);
    },
  ],
]);

function colorOfPart(part: Part): DesignJsonObject | undefined {
  const [first] = part;
  if (first === undefined) return undefined;
  if (part.length === 1 && isTokenHash(first)) return hexColor(first[4].value);
  if (part.length === 1 && isTokenIdent(first)) {
    const hex = NAMED_COLORS.get(first[4].value.toLowerCase());
    return hex === undefined ? undefined : hexColor(hex);
  }
  const name = functionName(first)?.replace(/a$/u, "");
  const reader = name === undefined ? undefined : COLOR_FUNCTIONS.get(name);
  const args = reader === undefined ? undefined : functionArguments(part);
  const alpha = args === undefined ? undefined : alphaOf(args.alpha);
  return reader === undefined || args === undefined || alpha === undefined
    ? undefined
    : reader(args.channels, alpha);
}

/** A length in `px` or `rem`, a bare `0` read as `0px`. */
function lengthOf(part: Part): DesignJsonObject | undefined {
  const [token] = part;
  if (part.length !== 1 || token === undefined) return undefined;
  if (isTokenNumber(token) && token[4].value === 0) {
    return { value: 0, unit: "px" };
  }
  if (!isTokenDimension(token)) return undefined;
  const unit = token[4].unit.toLowerCase();
  return unit === "px" || unit === "rem"
    ? { value: token[4].value, unit }
    : undefined;
}

function durationOf(part: Part): DesignJsonObject | undefined {
  const [token] = part;
  if (part.length !== 1 || token === undefined || !isTokenDimension(token))
    return undefined;
  const unit = token[4].unit.toLowerCase();
  return unit === "ms" || unit === "s"
    ? { value: token[4].value, unit }
    : undefined;
}

function cubicBezierOf(part: Part): DesignJson | undefined {
  const [first] = part;
  if (first === undefined || functionName(first) !== "cubic-bezier")
    return undefined;
  const points = part
    .slice(1, -1)
    .filter(
      (token) =>
        !isTokenWhitespace(token) &&
        !isTokenComment(token) &&
        !isTokenComma(token),
    );
  const numbers = points.filter(isTokenNumber);
  if (numbers.length !== 4 || numbers.length !== points.length) {
    return undefined;
  }
  const values = numbers.map((token) => token[4].value);
  const [x1 = -1, , x2 = -1] = values;
  return x1 >= 0 && x1 <= 1 && x2 >= 0 && x2 <= 1 ? values : undefined;
}

function numberOf(part: Part): number | undefined {
  const [token] = part;
  return part.length === 1 && token !== undefined && isTokenNumber(token)
    ? token[4].value
    : undefined;
}

const CSS_FONT_WEIGHTS = new Map([
  ["normal", 400],
  ["bold", 700],
]);

function fontWeightOf(part: Part): number | undefined {
  const [token] = part;
  if (part.length !== 1 || token === undefined) return undefined;
  if (isTokenIdent(token))
    return CSS_FONT_WEIGHTS.get(token[4].value.toLowerCase());
  const weight = numberOf(part);
  return weight !== undefined && weight >= 1 && weight <= 1000
    ? weight
    : undefined;
}

function fontFamilyOf(text: string): string[] | undefined {
  const families: string[] = [];
  for (const group of groups(text)) {
    const [only] = group;
    if (
      group.length === 1 &&
      only?.length === 1 &&
      only[0] !== undefined &&
      isTokenString(only[0])
    ) {
      families.push(only[0][4].value);
      continue;
    }
    const words = group.map((part) =>
      part.length === 1 && part[0] !== undefined && isTokenIdent(part[0])
        ? part[0][4].value
        : undefined,
    );
    if (words.length === 0 || words.some((word) => word === undefined))
      return undefined;
    families.push(words.join(" "));
  }
  return families.length === 0 ? undefined : families;
}

function shadowLayerOf(group: Part[]): DesignJsonObject | undefined {
  let inset = false;
  let layerColor: DesignJsonObject | undefined;
  const lengths: DesignJsonObject[] = [];
  for (const part of group) {
    const [first] = part;
    if (
      part.length === 1 &&
      first !== undefined &&
      isTokenIdent(first) &&
      first[4].value.toLowerCase() === "inset"
    ) {
      if (inset) return undefined;
      inset = true;
      continue;
    }
    const length = lengthOf(part);
    if (length !== undefined) {
      lengths.push(length);
      continue;
    }
    const partColor = colorOfPart(part);
    if (partColor === undefined || layerColor !== undefined) return undefined;
    layerColor = partColor;
  }
  const [
    offsetX,
    offsetY,
    blur = { value: 0, unit: "px" },
    spread = { value: 0, unit: "px" },
  ] = lengths;
  if (
    layerColor === undefined ||
    offsetX === undefined ||
    offsetY === undefined ||
    lengths.length > 4
  )
    return undefined;
  const layer: DesignJsonObject = {
    color: layerColor,
    offsetX,
    offsetY,
    blur,
    spread,
  };
  if (inset) layer.inset = true;
  return layer;
}

/** One shadow layer as a DTCG shadow, several as a list of them. */
function shadowOf(text: string): DesignJson | undefined {
  const layers: DesignJsonObject[] = [];
  for (const group of groups(text)) {
    const layer = shadowLayerOf(group);
    if (layer === undefined) return undefined;
    layers.push(layer);
  }
  const [only] = layers;
  return layers.length === 1 && only !== undefined ? only : layers;
}

type TypeReader = (text: string) => DesignJson | undefined;

/** A reader of a value that is one component value. */
function onePart(read: (part: Part) => DesignJson | undefined): TypeReader {
  return (text) => {
    const part = onlyPart(text);
    return part === undefined ? undefined : read(part);
  };
}

const READERS: Readonly<Partial<Record<TokenType, TypeReader>>> = {
  color: onePart(colorOfPart),
  dimension: onePart(lengthOf),
  duration: onePart(durationOf),
  cubicBezier: onePart(cubicBezierOf),
  number: onePart(numberOf),
  fontWeight: onePart(fontWeightOf),
  fontFamily: fontFamilyOf,
  shadow: shadowOf,
};

/** The types a value of an undeclared variable may be read as, by its name, in order. */
function typesByName(variable: string): readonly TokenType[] {
  if (variable.startsWith("--font-weight-")) return ["fontWeight"];
  if (variable.startsWith("--font-")) return ["fontFamily"];
  const words = variable.slice(2).split("-");
  if (words.includes("shadow") && !variable.includes("drop-shadow"))
    return ["shadow"];
  return ["color", "dimension", "duration", "number", "cubicBezier"];
}

/**
 * The DTCG value of a CSS value: of `declared`, the type the DMS or the
 * design gives the variable, or else of the first type its name and value
 * fit. A value no type the compiler writes can hold gives the reason.
 */
export function readTokenValue(
  variable: string,
  text: string,
  declared: TokenType | undefined,
): ValueReading {
  const candidates =
    declared === undefined ? typesByName(variable) : [declared];
  for (const type of candidates) {
    const value = READERS[type]?.(text);
    if (value !== undefined) return { type, value };
  }
  return {
    reason:
      declared === undefined
        ? `${text} is no value of a token type the design system compiles`
        : `${text} is not a ${declared}, the type the DMS gives ${variable}`,
  };
}
