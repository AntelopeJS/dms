import { topLevelArguments, topLevelWords } from "./css-split";
import { compositeOver, formatSrgb, parseSrgb, type Srgb } from "./srgb";

const GRADIENT = /^(?:repeating-)?(?:linear|radial|conic)-gradient\((.*)\)$/isu;
const GEOMETRY_WORD =
  /^(?:to|circle|ellipse|closest-side|closest-corner|farthest-side|farthest-corner|at|from|in)$/iu;
const LENGTH = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[a-z]+|%)?$/iu;
const CALC = /^calc\(.*\)$/isu;

/** A transition hint between two stops: a position with no colour. */
const HINT = "hint";

function isPosition(word: string): boolean {
  return LENGTH.test(word) || CALC.test(word);
}

function isGeometry(argument: string): boolean {
  const [first = ""] = topLevelWords(argument);
  return GEOMETRY_WORD.test(first) || isPosition(first);
}

function readStop(argument: string): Srgb | typeof HINT | undefined {
  const [first, ...positions] = topLevelWords(argument);
  if (first === undefined) return undefined;
  if (positions.length === 0 && isPosition(first)) return HINT;
  const color = parseSrgb(first);
  if (color === undefined) return undefined;
  return positions.length <= 2 && positions.every(isPosition)
    ? color
    : undefined;
}

function layerColours(layer: string): Srgb[] | undefined {
  const inner = GRADIENT.exec(layer)?.[1];
  if (inner === undefined) return undefined;
  const colours: Srgb[] = [];
  for (const [index, argument] of topLevelArguments(inner).entries()) {
    if (index === 0 && isGeometry(argument)) continue;
    const stop = readStop(argument);
    if (stop === undefined) return undefined;
    if (stop !== HINT) colours.push(stop);
  }
  return colours;
}

/**
 * The colour of every stop of every gradient in an evaluated CSS image (a
 * value with its `var()` read and its colours as `#rrggbb` or `rgba()`),
 * one list per layer, in the order written. The image is `none`, or
 * top-level `linear-`, `radial-` or `conic-gradient()` functions, `repeating-`
 * ones included, separated by commas. A gradient's first argument, its
 * direction or its size and position, is skipped, as is a transition hint
 * between two stops; a stop
 * is a colour followed by up to two positions. `undefined` when a layer is
 * not a gradient or a stop's colour cannot be read.
 */
export function imageStopColours(
  image: string,
): readonly (readonly Srgb[])[] | undefined {
  const text = image.trim();
  if (/^none$/iu.test(text)) return [];
  const layers: Srgb[][] = [];
  for (const layer of topLevelArguments(text)) {
    const colours = layerColours(layer);
    if (colours === undefined) return undefined;
    layers.push(colours);
  }
  return layers;
}

/**
 * The colours text on `fill` can sit on when `image` is drawn over it: the
 * fill, then every stop colour of every gradient of the image composited
 * source over onto the fill, whatever its position. `undefined` when
 * {@link imageStopColours} cannot read the image.
 */
export function fillSurfaces(
  fill: Srgb,
  image: string,
): readonly Srgb[] | undefined {
  const layers = imageStopColours(image);
  return layers === undefined
    ? undefined
    : [fill, ...layers.flat().map((stop) => compositeOver(stop, fill))];
}

/**
 * {@link fillSurfaces} over CSS text: `fill` as `#rrggbb` or `rgba()`, the
 * surfaces as `#rrggbb` when opaque, else `rgba()`. `undefined` when the fill
 * or the image cannot be read.
 */
export function fillSurfaceTexts(
  fill: string,
  image: string,
): readonly string[] | undefined {
  const base = parseSrgb(fill);
  const surfaces = base === undefined ? undefined : fillSurfaces(base, image);
  return surfaces?.map(formatSrgb);
}
