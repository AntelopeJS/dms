import type { Role } from "./axes";
import type { ColorValue } from "./color";
import { cssValue } from "./css-values";
import { compareNames } from "./natural-order";
import type { ResolvedToken } from "./resolve";
import { formatSrgb, type MixPart, mixSrgb, parseSrgb, toSrgb } from "./srgb";

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
const NUXT_UI_NEUTRAL_PALETTE = "old-neutral";
const REFERENCE = /var\(\s*(--[\w-]+)\s*\)/gu;
const COLOR_MIX = "color-mix(";
const IN_SRGB = /^in\s+srgb$/iu;
const TRAILING_PERCENT = /^(.*\S)\s+(\d+(?:\.\d+)?)%$/su;
const LEADING_PERCENT = /^(\d+(?:\.\d+)?)%\s+(\S.*)$/su;

function srgbText(color: ColorValue): string {
  return formatSrgb(toSrgb(color));
}

function addRolePalettes(
  values: Map<string, string>,
  uiColors: Readonly<Partial<Record<Role, string>>>,
): void {
  for (const [role, palette] of Object.entries(uiColors)) {
    const name = palette === "neutral" ? NUXT_UI_NEUTRAL_PALETTE : palette;
    for (const shade of SHADES) {
      const value = values.get(`--color-${name}-${shade}`);
      const variable = `--ui-color-${role}-${shade}`;
      if (value !== undefined && !values.has(variable)) {
        values.set(variable, value);
      }
    }
  }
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
 * The values of one input for targets that cannot run CSS variables: each
 * token, every color in sRGB; each role's palette as Nuxt UI names it,
 * `--ui-color-<role>-<step>`, the `neutral` palette read from `old-neutral`
 * as Nuxt UI reads it; and each formula no token replaces, once its `var()`
 * references resolve and its `color-mix(in srgb, …)` are computed. A formula
 * that reads an unknown variable, or mixes in another space or another color
 * syntax, has no value.
 */
export function resolvedValues(
  tokens: readonly ResolvedToken[],
  formulas: ReadonlyMap<string, string>,
  uiColors: Readonly<Partial<Record<Role, string>>>,
): Record<string, string> {
  const values = new Map(
    tokens.map((token) => [token.variable, cssValue(token, srgbText)]),
  );
  addRolePalettes(values, uiColors);
  const evaluating = new Set<string>();
  const valueOf = (variable: string): string | undefined => {
    const known = values.get(variable);
    if (known !== undefined) return known;
    const formula = formulas.get(variable);
    if (formula === undefined || evaluating.has(variable)) return undefined;
    evaluating.add(variable);
    const substituted = formula.replaceAll(
      REFERENCE,
      (reference: string, name: string) => valueOf(name) ?? reference,
    );
    evaluating.delete(variable);
    const value = substituted.includes("var(")
      ? undefined
      : withColorMixes(substituted);
    if (value !== undefined) values.set(variable, value);
    return value;
  };
  for (const variable of formulas.keys()) valueOf(variable);
  return Object.fromEntries(
    [...values].sort(([left], [right]) => compareNames(left, right)),
  );
}
