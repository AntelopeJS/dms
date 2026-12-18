import type { Role } from "./axes";
import type { CssBlock } from "./compile";
import { canvasColours, fillSurfaces, surfaceColours } from "./css-image";
import type { DesignIssue } from "./design-error";
import { formulaValue } from "./formulas";
import { evaluate, type ValueReader } from "./resolved-values";
import { compositeOver, contrastRatio, parseSrgb, type Srgb } from "./srgb";

/**
 * Text on a fill, such as a solid button's label: the compiler writes, in
 * light and dark at each contrast, the first of `inks` that reads at 4.5:1 or
 * more on `fill`, else black or white, whichever has the better worst ratio.
 * That one is written even when it stays under 4.5:1, as it can where the
 * surfaces range from light to dark, and the Health panel reports it. With an
 * `image` that is not `none`, the ink reads at 4.5:1 on the fill, on every
 * stop colour of the image composited over it and on the colours between the
 * stops as CSS interpolates them, the worst case. A fill that is translucent sits on the card surface over the canvas
 * (`--dms-surface-card` over `--ui-bg-muted` and `--dms-canvas-layer`), so the
 * ink reads on the fill composited over each colour that shows there. A token
 * of the variable is a design system's own ink and wins.
 */
export interface OnColour {
  /** The fill the text sits on, a CSS value such as `var(--ui-color-success-500)`. */
  readonly fill: string;
  /**
   * The image drawn over the fill, a CSS value that evaluates to `none` or to
   * gradients, such as `var(--dms-accent-fill-image)`.
   */
  readonly image?: string | undefined;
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
  for (const [variable, { fill, image, inks, written }] of Object.entries(
    onColours,
  )) {
    const prepare = (text: string) =>
      formulaValue(`onColours.${variable}`, variable, text, inputRoles, issues);
    const [preparedFill, ...preparedInks] = [fill, ...inks].map(prepare);
    if (preparedFill === undefined) continue;
    const preparedImage = image === undefined ? undefined : prepare(image);
    prepared.set(variable, {
      fill: preparedFill,
      image: preparedImage,
      inks: preparedInks.filter((ink) => ink !== undefined),
      written: written ?? {},
    });
  }
  return prepared;
}

function colour(expression: string, values: ValueReader): Srgb | undefined {
  const text = evaluate(expression, values);
  return text === undefined ? undefined : parseSrgb(text);
}

function opaque(expression: string, values: ValueReader): Srgb | undefined {
  const color = colour(expression, values);
  return color?.alpha === 1 ? color : undefined;
}

/**
 * The colours a translucent fill sits on: the card surface where a button is,
 * composited over every colour the canvas can show. `undefined` when the card
 * surface, the canvas colour or its layer cannot be read, so a design without
 * the DMS layer reads none.
 */
function backdrops(values: ValueReader): readonly Srgb[] | undefined {
  const ground = opaque("var(--ui-bg-muted)", values);
  const layer = evaluate("var(--dms-canvas-layer)", values);
  const card = colour("var(--dms-surface-card)", values);
  if (ground === undefined || layer === undefined || card === undefined) {
    return undefined;
  }
  const canvas = canvasColours(ground, layer);
  return canvas && surfaceColours(card, canvas);
}

/**
 * The opaque colours a fill shows as: itself when it is opaque, else itself
 * composited over each of the {@link backdrops}. `undefined` when it is
 * translucent and nothing can be read behind it.
 */
function shownFills(
  fill: string,
  values: ValueReader,
): readonly Srgb[] | undefined {
  const color = colour(fill, values);
  if (color === undefined) return undefined;
  if (color.alpha === 1) return [color];
  return backdrops(values)?.map((under) => compositeOver(color, under));
}

/**
 * The colours an ink must read on: the opaque fill, and, when the image
 * evaluates to something other than `none`, each stop of it composited over
 * the fill. `undefined` when the image cannot be evaluated or read.
 */
function surfaces(
  fills: readonly Srgb[],
  image: string | undefined,
  values: ValueReader,
): readonly Srgb[] | undefined {
  if (image === undefined) return fills;
  const evaluated = evaluate(image, values);
  if (evaluated === undefined) return undefined;
  const lists = fills.map((fill) => fillSurfaces(fill, evaluated));
  return lists.every((list) => list !== undefined) ? lists.flat() : undefined;
}

function chooseInk(
  inks: readonly string[],
  on: readonly Srgb[],
  values: ValueReader,
): string {
  const ratioOf = (ink: string): number => {
    const color = opaque(ink, values);
    return color === undefined
      ? 0
      : Math.min(...on.map((surface) => contrastRatio(color, surface)));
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
    const unreadableImage: CssBlock[] = [];
    for (const { block, values, fallbackOrders } of contexts) {
      if (values.read(variable) !== undefined) continue;
      const fills = shownFills(onColour.fill, values);
      if (fills === undefined) {
        unreadable.push(block);
        continue;
      }
      const on = surfaces(fills, onColour.image, values);
      if (on === undefined) {
        unreadableImage.push(block);
        continue;
      }
      const picked = chooseInk(onColour.inks, on, values);
      const ink = onColour.written?.[picked] ?? picked;
      if (fallbackOrders.some((order) => inherited(order, variable) !== ink)) {
        chosen.get(block)?.set(variable, ink);
      }
    }
    if (unreadable.length > 0) {
      issues.push({
        path: `onColours.${variable}`,
        message: `its fill, ${onColour.fill}, has no color to read in ${unreadable.join(", ")}, opaque or translucent over the card surface and the canvas, so no ink can be chosen by contrast: declare a token of ${variable}`,
      });
    }
    if (unreadableImage.length > 0) {
      issues.push({
        path: `onColours.${variable}`,
        message: `its image, ${onColour.image ?? "none"}, has no gradient with readable stop colors in ${unreadableImage.join(", ")}, so no ink can be chosen by contrast: declare a token of ${variable}`,
      });
    }
  }
  return chosen;
}
