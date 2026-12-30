import {
  type CSSToken,
  isTokenComma,
  isTokenComment,
  isTokenDelim,
  isTokenDimension,
  isTokenFunction,
  isTokenIdent,
  isTokenNumber,
  isTokenOpenParen,
  isTokenCloseParen,
  isTokenPercentage,
  isTokenString,
  isTokenWhitespace,
} from "@csstools/css-tokenizer";
import {
  type ColorValue,
  parseCssColor,
  type TokenType,
} from "@antelopejs/dms-design";
import type {
  DesignJson,
  DesignJsonObject,
} from "@antelopejs/interface-dms-builder";
import { cssTokens } from "./design-migration-css";

export interface TokenValue {
  readonly type: TokenType;
  readonly value: DesignJson;
}

export type ValueReading = TokenValue | { readonly reason: string };

type Part = readonly CSSToken[];

const VALUE_FUNCTIONS = new Set([
  "rgb",
  "rgba",
  "hsl",
  "hsla",
  "oklch",
  "oklab",
  "cubic-bezier",
]);

function functionName(token: CSSToken): string | undefined {
  return isTokenFunction(token) ? token[4].value.toLowerCase() : undefined;
}

export function isFormula(text: string): boolean {
  return cssTokens(text).some((token) => {
    const name = functionName(token);
    return name !== undefined && !VALUE_FUNCTIONS.has(name);
  });
}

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

function outOfRange(token: CSSToken, max: number): boolean {
  if (isTokenPercentage(token)) {
    return token[4].value < 0 || token[4].value > 100;
  }
  return isTokenNumber(token) && (token[4].value < 0 || token[4].value > max);
}

function hasClampedArgument(part: Part): boolean {
  const [first] = part;
  if (first === undefined || !isTokenFunction(first)) return false;
  const args = part
    .slice(1, -1)
    .filter(
      (token) =>
        !isTokenWhitespace(token) &&
        !isTokenComment(token) &&
        !isTokenComma(token),
    );
  const name = functionName(first);
  const slash = args.findIndex(
    (token) => isTokenDelim(token) && token[4].value === "/",
  );
  const alpha =
    slash >= 0
      ? args[slash + 1]
      : name !== "color" && args.length === 4
        ? args[3]
        : undefined;
  if (alpha !== undefined && outOfRange(alpha, 1)) return true;
  if (name !== "rgb" && name !== "rgba") return false;
  const channels = slash >= 0 ? args.slice(0, slash) : args.slice(0, 3);
  return channels.some((token) => outOfRange(token, 255));
}

function colorValue(parsed: ColorValue): DesignJsonObject {
  const value: DesignJsonObject = {
    colorSpace: parsed.colorSpace,
    components: [...parsed.components],
  };
  if (parsed.alpha !== undefined) value.alpha = parsed.alpha;
  if (parsed.hex !== undefined) value.hex = parsed.hex;
  return value;
}

function colorOfPart(part: Part): DesignJsonObject | undefined {
  if (part.length === 0 || hasClampedArgument(part)) return undefined;
  const parsed = parseCssColor(part.map((token) => token[1]).join(""));
  return parsed === undefined ? undefined : colorValue(parsed);
}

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

const CSS_WIDE_KEYWORDS = new Set([
  "inherit",
  "initial",
  "unset",
  "revert",
  "revert-layer",
]);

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
    const family = words.join(" ");
    if (CSS_WIDE_KEYWORDS.has(family.toLowerCase())) return undefined;
    families.push(family);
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

const FONT_SETTING = /-(?:feature-settings|variation-settings|smoothing)$/u;

function typesByName(variable: string): readonly TokenType[] {
  if (variable.startsWith("--font-weight-")) return ["fontWeight"];
  if (variable.startsWith("--font-")) {
    return FONT_SETTING.test(variable) ? [] : ["fontFamily"];
  }
  const words = variable.slice(2).split("-");
  if (words.includes("shadow") && !variable.includes("drop-shadow"))
    return ["shadow"];
  return ["color", "number", "dimension", "duration", "cubicBezier"];
}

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
