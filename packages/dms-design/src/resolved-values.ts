import type { Role } from "./axes";
import type { ColorValue } from "./color";
import { cssValue } from "./css-values";
import { topLevelArguments } from "./css-split";
import { compareNames } from "./natural-order";
import { PALETTE_STEPS } from "./palette";
import type { ResolvedToken } from "./resolve";
import { paletteStep } from "./role-palettes";
import { formatSrgb, type MixPart, mixSrgb, parseSrgb, toSrgb } from "./srgb";

const REFERENCE = /var\(\s*(--[\w-]+)\s*(?:,\s*([^(),]*?)\s*)?\)/gu;
const COLOR_KEYWORD = /^(?:black|white|transparent)$/iu;
const COLOR_MIX = "color-mix(";
const IN_SRGB = /^in\s+srgb$/iu;
const COLOR_KEYWORD_TRANSPARENT =
  /^transparent(?:\s+\d+(?:\.\d+)?%)?$|^\d+(?:\.\d+)?%\s+transparent$/iu;
const IN_OKLAB = /^in\s+oklab$/iu;
const TRAILING_PERCENT = /^(.*\S)\s+(\d+(?:\.\d+)?)%$/su;
const LEADING_PERCENT = /^(\d+(?:\.\d+)?)%\s+(\S.*)$/su;

function srgbText(color: ColorValue): string {
  return formatSrgb(toSrgb(color));
}

function closingParenthesis(text: string, from: number): number | undefined {
  let depth = 1;
  for (let index = from; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") depth -= 1;
    if (depth === 0) return index;
  }
  return undefined;
}

function mixPart(text: string): MixPart | undefined {
  const trailing = TRAILING_PERCENT.exec(text);
  const leading = LEADING_PERCENT.exec(text);
  const [colorText, percent] = trailing
    ? [trailing[1], trailing[2]]
    : leading
      ? [leading[2], leading[1]]
      : [text, undefined];
  const color = parseSrgb(colorText ?? "");
  if (color === undefined) return undefined;
  return percent === undefined
    ? { color }
    : { color, percent: Number(percent) };
}

function withColorMixes(text: string): string | undefined {
  let result = text;
  for (
    let start = result.lastIndexOf(COLOR_MIX);
    start !== -1;
    start = result.lastIndexOf(COLOR_MIX)
  ) {
    const open = start + COLOR_MIX.length;
    const close = closingParenthesis(result, open);
    if (close === undefined) return undefined;
    const [space, first, second, ...rest] = topLevelArguments(
      result.slice(open, close),
    );
    if (space === undefined || rest.length > 0) return undefined;
    const firstPart = mixPart(first ?? "");
    const secondPart = mixPart(second ?? "");
    const clearEnd = [first, second].some((part) =>
      COLOR_KEYWORD_TRANSPARENT.test(part ?? ""),
    );
    if (!IN_SRGB.test(space) && !(IN_OKLAB.test(space) && clearEnd)) {
      return undefined;
    }
    const mixed =
      firstPart && secondPart ? mixSrgb(firstPart, secondPart) : undefined;
    if (mixed === undefined) return undefined;
    result = `${result.slice(0, start)}${formatSrgb(mixed)}${result.slice(close + 1)}`;
  }
  return result;
}

function asSrgbText(text: string): string {
  const color = COLOR_KEYWORD.test(text.trim()) ? parseSrgb(text) : undefined;
  return color === undefined ? text : formatSrgb(color);
}

export function evaluate(
  expression: string,
  values: ValueReader,
): string | undefined {
  const substitute = (reference: string, name: string, fallback?: string) => {
    const value = values.read(name);
    if (value === undefined)
      return values.variables.has(name) ? reference : (fallback ?? reference);
    return value.includes("var(") ? reference : value;
  };
  let substituted = expression;
  for (let before = ""; before !== substituted;) {
    before = substituted;
    substituted = substituted.replaceAll(REFERENCE, substitute);
  }
  if (substituted.includes("var(")) return undefined;
  const mixed = withColorMixes(substituted);
  return mixed === undefined ? undefined : asSrgbText(mixed);
}

export interface ValueReader {
  readonly variables: ReadonlySet<string>;
  readonly read: (variable: string) => string | undefined;
}

export function valueReader(
  tokens: readonly ResolvedToken[],
  formulas: ReadonlyMap<string, string>,
  uiColors: Readonly<Partial<Record<Role, string>>>,
): ValueReader {
  const byVariable = new Map(tokens.map((token) => [token.variable, token]));
  const roleSteps = new Map(
    Object.entries(uiColors).flatMap(([role, palette]) =>
      PALETTE_STEPS.map((step) => [
        `--ui-color-${role}-${step}`,
        paletteStep(palette, step),
      ]),
    ),
  );
  const values = new Map<string, string>();
  const evaluating = new Set<string>();
  const variables: ReadonlySet<string> = new Set([
    ...byVariable.keys(),
    ...roleSteps.keys(),
    ...formulas.keys(),
  ]);
  const read = (variable: string): string | undefined => {
    const known = values.get(variable);
    if (known !== undefined) return known;
    const token = byVariable.get(variable);
    const step = roleSteps.get(variable);
    const formula = formulas.get(variable);
    let value: string | undefined;
    if (token !== undefined) value = cssValue(token, srgbText);
    else if (step !== undefined) value = read(step);
    else if (formula !== undefined && !evaluating.has(variable)) {
      evaluating.add(variable);
      value = evaluate(formula, reader);
      evaluating.delete(variable);
    }
    if (value !== undefined) values.set(variable, value);
    return value;
  };
  const reader: ValueReader = { variables, read };
  return reader;
}

export function resolvedValues(reader: ValueReader): Record<string, string> {
  return Object.fromEntries(
    [...reader.variables]
      .flatMap((variable) => {
        const value = reader.read(variable);
        return value === undefined ? [] : [[variable, value] as const];
      })
      .sort(([left], [right]) => compareNames(left, right)),
  );
}
