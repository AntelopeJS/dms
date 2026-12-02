import type { Role } from "./axes";
import type { DesignIssue } from "./design-error";
import { formulaValue } from "./formulas";
import { evaluate, type ValueReader } from "./resolved-values";
import { contrastRatio, parseSrgb, type Srgb } from "./srgb";

/**
 * Text on a fill, such as a solid button's label: the compiler writes, per
 * scheme, the first of `inks` that reads at 4.5:1 or more on `fill`, else
 * black or white, whichever reads better, which always reaches 4.5:1. A
 * token of the variable is a design system's own ink and wins.
 */
export interface OnColour {
  /** The fill the text sits on, a CSS value such as `var(--ui-color-success-500)`. */
  readonly fill: string;
  /** The inks to try in order, CSS values such as `var(--ui-color-success-950)`. */
  readonly inks: readonly string[];
}

/** The minimum WCAG contrast of body text, 15 px at weight 600 included. */
const AA = 4.5;

const BLACK_AND_WHITE = ["#000000", "#ffffff"] as const;

/** Each scheme's values: tokens, role palette steps and formulas. */
export type SchemeValues = Readonly<Record<"light" | "dark", ValueReader>>;

export function prepareOnColours(
  onColours: Readonly<Record<string, OnColour>>,
  inputRoles: ReadonlyMap<string, Role>,
  issues: DesignIssue[],
): Map<string, OnColour> {
  const prepared = new Map<string, OnColour>();
  for (const [variable, { fill, inks }] of Object.entries(onColours)) {
    const [preparedFill, ...preparedInks] = [fill, ...inks].map((text) =>
      formulaValue(`onColours.${variable}`, variable, text, inputRoles, issues),
    );
    if (preparedFill === undefined) continue;
    prepared.set(variable, {
      fill: preparedFill,
      inks: preparedInks.filter((ink) => ink !== undefined),
    });
  }
  return prepared;
}

function opaque(expression: string, values: ValueReader): Srgb | undefined {
  const text = evaluate(expression, values.read);
  const color = text === undefined ? undefined : parseSrgb(text);
  return color?.alpha === 1 ? color : undefined;
}

function chooseInk(
  inks: readonly string[],
  fillColor: Srgb,
  values: ValueReader,
): string {
  const ratioOf = (ink: string): number => {
    const color = opaque(ink, values);
    return color === undefined ? 0 : contrastRatio(color, fillColor);
  };
  const readable = inks.find((ink) => ratioOf(ink) >= AA);
  if (readable !== undefined) return readable;
  const [black, white] = BLACK_AND_WHITE;
  return ratioOf(black) >= ratioOf(white) ? black : white;
}

/**
 * The ink each on-colour takes in light and in dark, the dark one only where
 * it differs from light. A variable a token holds in a scheme keeps the
 * token there; a fill with no opaque value is an issue.
 */
export function chooseInks(
  onColours: ReadonlyMap<string, OnColour>,
  schemes: SchemeValues,
  issues: DesignIssue[],
): Record<"light" | "dark", Map<string, string>> {
  const chosen = {
    light: new Map<string, string>(),
    dark: new Map<string, string>(),
  };
  for (const [variable, onColour] of onColours) {
    for (const scheme of ["light", "dark"] as const) {
      const values = schemes[scheme];
      if (values.read(variable) !== undefined) continue;
      const fillColor = opaque(onColour.fill, values);
      if (fillColor === undefined) {
        issues.push({
          path: `onColours.${variable}`,
          message: `its fill, ${onColour.fill}, has no opaque color in ${scheme}, so no ink can be chosen by contrast: declare a token of ${variable}`,
        });
        continue;
      }
      const ink = chooseInk(onColour.inks, fillColor, values);
      if (scheme === "light" || chosen.light.get(variable) !== ink) {
        chosen[scheme].set(variable, ink);
      }
    }
  }
  return chosen;
}
