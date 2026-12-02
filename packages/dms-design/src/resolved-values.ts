import type { Role } from "./axes";
import type { ColorValue } from "./color";
import { cssValue } from "./css-values";
import { compareNames } from "./natural-order";
import type { ResolvedToken } from "./resolve";
import { paletteStep, STEPS } from "./role-palettes";
import { formatSrgb, type MixPart, mixSrgb, parseSrgb, toSrgb } from "./srgb";

const REFERENCE = /var\(\s*(--[\w-]+)\s*\)/gu;
const COLOR_MIX = "color-mix(";
const IN_SRGB = /^in\s+srgb$/iu;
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

function topLevelArguments(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "(") depth += 1;
    if (text[index] === ")") depth -= 1;
    if (text[index] === "," && depth === 0) {
      parts.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts;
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
    if (space === undefined || !IN_SRGB.test(space) || rest.length > 0) {
      return undefined;
    }
    const firstPart = mixPart(first ?? "");
    const secondPart = mixPart(second ?? "");
    const mixed =
      firstPart && secondPart ? mixSrgb(firstPart, secondPart) : undefined;
    if (mixed === undefined) return undefined;
    result = `${result.slice(0, start)}${formatSrgb(mixed)}${result.slice(close + 1)}`;
  }
  return result;
}

/**
 * A CSS value once its `var()` references read `valueOf` and its
 * `color-mix(in srgb, …)` are computed, or `undefined` when a reference has
 * no value or a mix is in another space or another color syntax.
 */
export function evaluate(
  expression: string,
  valueOf: (variable: string) => string | undefined,
): string | undefined {
  const substituted = expression.replaceAll(
    REFERENCE,
    (reference: string, name: string) => valueOf(name) ?? reference,
  );
  return substituted.includes("var(") ? undefined : withColorMixes(substituted);
}

/** The values of one input, each read and converted on demand. */
export interface ValueReader {
  /** The tokens, the role palette steps and the formulas, in no order. */
  readonly variables: ReadonlySet<string>;
  readonly read: (variable: string) => string | undefined;
}

/**
 * Reads the values of one input for targets that cannot run CSS variables:
 * each token, every color in sRGB; each role's palette as Nuxt UI names it,
 * `--ui-color-<role>-<step>`, the `neutral` palette read from `old-neutral`
 * as Nuxt UI reads it; and each formula no token replaces, once its `var()`
 * references resolve and its `color-mix(in srgb, …)` are computed. A formula
 * that reads an unknown variable, or mixes in another space or another color
 * syntax, has no value.
 */
export function valueReader(
  tokens: readonly ResolvedToken[],
  formulas: ReadonlyMap<string, string>,
  uiColors: Readonly<Partial<Record<Role, string>>>,
): ValueReader {
  const byVariable = new Map(tokens.map((token) => [token.variable, token]));
  const roleSteps = new Map(
    Object.entries(uiColors).flatMap(([role, palette]) =>
      STEPS.map((step) => [
        `--ui-color-${role}-${step}`,
        paletteStep(palette, step),
      ]),
    ),
  );
  const values = new Map<string, string>();
  const evaluating = new Set<string>();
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
      value = evaluate(formula, read);
      evaluating.delete(variable);
    }
    if (value !== undefined) values.set(variable, value);
    return value;
  };
  return {
    variables: new Set([
      ...byVariable.keys(),
      ...roleSteps.keys(),
      ...formulas.keys(),
    ]),
    read,
  };
}

/** Every value a {@link ValueReader} gives, sorted by name. */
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
