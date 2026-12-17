import type { Role } from "./axes";
import type { CssBlock } from "./compile";
import type { DesignIssue } from "./design-error";
import { formulaValue } from "./formulas";
import { evaluate, type ValueReader } from "./resolved-values";
import { contrastRatio, parseSrgb, type Srgb } from "./srgb";

/**
 * Text on a fill, such as a solid button's label: the compiler writes, in
 * light and dark at each contrast, the first of `inks` that reads at 4.5:1 or
 * more on `fill`, else black or white, whichever reads better, which always
 * reaches 4.5:1. A token of the variable is a design system's own ink and
 * wins.
 */
export interface OnColour {
  /** The fill the text sits on, a CSS value such as `var(--ui-color-success-500)`. */
  readonly fill: string;
  /** The inks to try in order, CSS values such as `var(--ui-color-success-950)`. */
  readonly inks: readonly string[];
  /**
   * What the compiler writes in place of an ink, by ink: a variable that
   * holds a choice made by contrast, such as a display keyword, rather than
   * a colour. An ink with no entry is written as it is.
   */
  readonly written?: Readonly<Record<string, string>>;
}

const AA = 4.5;

const BLACK_AND_WHITE = ["#000000", "#ffffff"] as const;

export interface InkContext {
  readonly block: CssBlock;
  readonly values: ValueReader;
  readonly fallbackOrders: readonly (readonly CssBlock[])[];
}

export function prepareOnColours(
  onColours: Readonly<Record<string, OnColour>>,
  inputRoles: ReadonlyMap<string, Role>,
  issues: DesignIssue[],
): Map<string, OnColour> {
  const prepared = new Map<string, OnColour>();
  for (const [variable, { fill, inks, written }] of Object.entries(onColours)) {
    const [preparedFill, ...preparedInks] = [fill, ...inks].map((text) =>
      formulaValue(`onColours.${variable}`, variable, text, inputRoles, issues),
    );
    if (preparedFill === undefined) continue;
    prepared.set(variable, {
      fill: preparedFill,
      inks: preparedInks.filter((ink) => ink !== undefined),
      written: written ?? {},
    });
  }
  return prepared;
}

function opaque(expression: string, values: ValueReader): Srgb | undefined {
  const text = evaluate(expression, values);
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

export function chooseInks(
  onColours: ReadonlyMap<string, OnColour>,
  contexts: readonly InkContext[],
  issues: DesignIssue[],
): Map<CssBlock, Map<string, string>> {
  const chosen = new Map(
    contexts.map(({ block }) => [block, new Map<string, string>()]),
  );
  const inherited = (order: readonly CssBlock[], variable: string) =>
    order
      .map((block) => chosen.get(block)?.get(variable))
      .find((ink) => ink !== undefined);
  for (const [variable, onColour] of onColours) {
    const unreadable: CssBlock[] = [];
    for (const { block, values, fallbackOrders } of contexts) {
      if (values.read(variable) !== undefined) continue;
      const fillColor = opaque(onColour.fill, values);
      if (fillColor === undefined) {
        unreadable.push(block);
        continue;
      }
      const picked = chooseInk(onColour.inks, fillColor, values);
      const ink = onColour.written?.[picked] ?? picked;
      if (fallbackOrders.some((order) => inherited(order, variable) !== ink)) {
        chosen.get(block)?.set(variable, ink);
      }
    }
    if (unreadable.length > 0) {
      issues.push({
        path: `onColours.${variable}`,
        message: `its fill, ${onColour.fill}, has no opaque color in ${unreadable.join(", ")}, so no ink can be chosen by contrast: declare a token of ${variable}`,
      });
    }
  }
  return chosen;
}
