import { topLevelArguments, topLevelWords } from "./css-split";
import {
  compositeOver,
  formatSrgb,
  luminance,
  parseSrgb,
  type Srgb,
} from "./srgb";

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

/**
 * The colours the canvas can show: `ground`, the colour it is painted in, and
 * every combination of one stop or none from each layer of `layer`, each stop
 * composited over what lies under it in paint order, the last layer first and
 * the first layer on top. Two layers of eight stops make 81 colours at most.
 * `layer` is an evaluated CSS image, such as the resolved
 * `--dms-canvas-layer`. `undefined` when {@link imageStopColours} cannot read
 * it.
 */
export function canvasColours(
  ground: Srgb,
  layer: string,
): readonly Srgb[] | undefined {
  const layers = imageStopColours(layer);
  if (layers === undefined) return undefined;
  let shown: readonly Srgb[] = [ground];
  for (const stops of [...layers].reverse()) {
    shown = shown.flatMap((under) => [
      under,
      ...stops.map((stop) => compositeOver(stop, under)),
    ]);
  }
  return shown;
}

/**
 * The colours a surface shows over `canvas`, the colours the canvas can show:
 * the surface itself when it is opaque, else the surface composited over each
 * of them, the worst case a text on a translucent surface can meet.
 */
export function surfaceColours(
  surface: Srgb,
  canvas: readonly Srgb[],
): readonly Srgb[] {
  return surface.alpha >= 1
    ? [surface]
    : canvas.map((under) => compositeOver(surface, under));
}

const BLACK: Srgb = { rgb: [0, 0, 0], alpha: 1 };
const WHITE: Srgb = { rgb: [1, 1, 1], alpha: 1 };
const MATCH_STEPS = 24;

/**
 * The colours a surface that floats over content of any colour can show behind
 * `text`, the worst case of a menu or a popover, which the canvas does not
 * bound. A translucent surface over any content lies between its composite
 * over black and over white, so a text whose luminance falls between those two
 * can meet content that makes the backdrop match it, at a contrast of 1:1. The
 * list is the two composites and, when `text` falls between them, that
 * matching composite: the surface over the grey that gives the text's own
 * luminance. An opaque surface is itself.
 */
export function floatingSurfaceColours(
  surface: Srgb,
  text: Srgb,
): readonly Srgb[] {
  if (surface.alpha >= 1) return [surface];
  const dark = compositeOver(surface, BLACK);
  const light = compositeOver(surface, WHITE);
  const target = luminance(text);
  if (target <= luminance(dark) || target >= luminance(light)) {
    return [dark, light];
  }
  let low = 0;
  let high = 1;
  for (let step = 0; step < MATCH_STEPS; step += 1) {
    const grey = (low + high) / 2;
    const shown = compositeOver(surface, { rgb: [grey, grey, grey], alpha: 1 });
    if (luminance(shown) < target) low = grey;
    else high = grey;
  }
  const grey = (low + high) / 2;
  return [
    dark,
    compositeOver(surface, { rgb: [grey, grey, grey], alpha: 1 }),
    light,
  ];
}

const ALIAS = /^var\(\s*(--[\w-]+)\s*\)$/u;
const MAX_ALIASES = 8;

function valueOf(
  values: Readonly<Record<string, string>>,
  name: string,
  aliases = 0,
): string | undefined {
  const value = Object.hasOwn(values, name) ? values[name] : undefined;
  if (value === undefined || aliases > MAX_ALIASES) return undefined;
  const alias = ALIAS.exec(value.trim())?.[1];
  return alias === undefined ? value : valueOf(values, alias, aliases + 1);
}

function colourOf(
  values: Readonly<Record<string, string>>,
  name: string,
): Srgb | undefined {
  const value = valueOf(values, name);
  return value === undefined ? undefined : parseSrgb(value);
}

/** The variables the canvas is drawn from: its colour and its image. */
const CANVAS_GROUND = "--ui-bg-muted";
const CANVAS_LAYER = "--dms-canvas-layer";

/**
 * {@link canvasColours} over the resolved values of a design, a variable and
 * its text, which the Vue layer holds: the colours of `--ui-bg-muted` and
 * `--dms-canvas-layer`, as `#rrggbb` when opaque, else `rgba()`, with a plain
 * `var()` alias followed. `undefined` when a value is missing or cannot be
 * read, and for a ground that is not opaque.
 */
export function canvasTexts(
  values: Readonly<Record<string, string>>,
): readonly string[] | undefined {
  const ground = colourOf(values, CANVAS_GROUND);
  const layer = valueOf(values, CANVAS_LAYER);
  if (ground === undefined || ground.alpha < 1 || layer === undefined) {
    return undefined;
  }
  return canvasColours(ground, layer)?.map(formatSrgb);
}

/**
 * The colours the variable `surface` shows over the canvas of `values`
 * ({@link canvasTexts}): the surface itself when it is opaque, else the surface
 * composited over every colour the canvas can show ({@link surfaceColours}),
 * each as `#rrggbb`. `undefined` when the surface, the canvas colour or its
 * image cannot be read.
 */
export function surfaceTextsOverCanvas(
  values: Readonly<Record<string, string>>,
  surface: string,
): readonly string[] | undefined {
  const colour = colourOf(values, surface);
  if (colour === undefined) return undefined;
  if (colour.alpha >= 1) return [formatSrgb(colour)];
  const ground = colourOf(values, CANVAS_GROUND);
  const layer = valueOf(values, CANVAS_LAYER);
  if (ground === undefined || ground.alpha < 1 || layer === undefined) {
    return undefined;
  }
  const canvas = canvasColours(ground, layer);
  return canvas && surfaceColours(colour, canvas).map(formatSrgb);
}

/**
 * The colours the variable `surface` shows behind `text` when it floats over
 * content of any colour ({@link floatingSurfaceColours}), each as `#rrggbb`,
 * the surface itself when it is opaque. `surface` and `text` are variables of
 * `values`, the resolved values of a design. `undefined` when either cannot be
 * read as a colour.
 */
export function floatingSurfaceTexts(
  values: Readonly<Record<string, string>>,
  surface: string,
  text: string,
): readonly string[] | undefined {
  const colour = colourOf(values, surface);
  const ink = colourOf(values, text);
  if (colour === undefined || ink === undefined) return undefined;
  return floatingSurfaceColours(colour, ink).map(formatSrgb);
}
