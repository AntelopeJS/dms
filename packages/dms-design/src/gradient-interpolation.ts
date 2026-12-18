import type { Srgb } from "./srgb";

type Vector = readonly [number, number, number];

const SPACES = ["srgb", "srgb-linear", "oklab", "oklch"] as const;
const HUE_METHODS = ["shorter", "longer", "increasing", "decreasing"] as const;

type Space = (typeof SPACES)[number];

type HueMethod = (typeof HUE_METHODS)[number];

/** How a gradient interpolates between two stops: its colour space and, in a polar one, its hue path. */
export interface Interpolation {
  readonly space: Space;
  readonly hue: HueMethod;
}

const isSpace = (name: string): name is Space =>
  SPACES.some((space) => space === name);

const isHueMethod = (name: string): name is HueMethod =>
  HUE_METHODS.some((method) => method === name);

const IN_SPACE =
  /(?:^|\s)in\s+([a-z][a-z0-9-]*)(?:\s+([a-z]+)\s+hue)?(?=\s|$)/iu;

/** What CSS interpolates a gradient in when it names no space. */
export const DEFAULT_INTERPOLATION: Interpolation = {
  space: "srgb",
  hue: "shorter",
};

/**
 * The interpolation a gradient's first argument names with `in <space>`, and
 * `in srgb` when it names none, as CSS does. `undefined` for a space or a hue
 * path the DMS does not evaluate: only `srgb`, `srgb-linear`, `oklab` and
 * `oklch` are read.
 */
export function interpolationOf(argument: string): Interpolation | undefined {
  const [, space, hue] = IN_SPACE.exec(argument) ?? [];
  if (space === undefined) return DEFAULT_INTERPOLATION;
  const name = space.toLowerCase();
  const path = hue?.toLowerCase() ?? "shorter";
  return isSpace(name) && isHueMethod(path)
    ? { space: name, hue: path }
    : undefined;
}

function toLinear(value: number): number {
  const magnitude = Math.abs(value);
  const linear =
    magnitude <= 0.04045
      ? magnitude / 12.92
      : ((magnitude + 0.055) / 1.055) ** 2.4;
  return Math.sign(value) * linear;
}

function fromLinear(value: number): number {
  const magnitude = Math.abs(value);
  const encoded =
    magnitude <= 0.0031308
      ? magnitude * 12.92
      : 1.055 * magnitude ** (1 / 2.4) - 0.055;
  return Math.sign(value) * encoded;
}

function linearToOklab([red, green, blue]: Vector): Vector {
  const long = Math.cbrt(
    0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue,
  );
  const medium = Math.cbrt(
    0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue,
  );
  const short = Math.cbrt(
    0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue,
  );
  return [
    0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short,
    1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short,
    0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short,
  ];
}

function oklabToLinear([lightness, a, b]: Vector): Vector {
  const long = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short,
    -1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short,
    -0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short,
  ];
}

/** Below this chroma an oklch colour has no hue of its own, as CSS reads it: the other stop's hue stands in. */
const POWERLESS = 1e-4;

/** The coordinates `color` interpolates as in `space`, a hue as `undefined` when the colour has none. */
function coordinates(
  { rgb }: Srgb,
  space: Space,
): readonly [number, number, number | undefined] {
  if (space === "srgb") return rgb;
  const linear: Vector = [toLinear(rgb[0]), toLinear(rgb[1]), toLinear(rgb[2])];
  if (space === "srgb-linear") return linear;
  const [lightness, a, b] = linearToOklab(linear);
  if (space === "oklab") return [lightness, a, b];
  const chroma = Math.hypot(a, b);
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  return [
    lightness,
    chroma,
    chroma < POWERLESS ? undefined : (hue + 360) % 360,
  ];
}

function fromCoordinates([first, second, third]: Vector, space: Space): Vector {
  if (space === "srgb") return [first, second, third];
  if (space === "srgb-linear") {
    return [fromLinear(first), fromLinear(second), fromLinear(third)];
  }
  const lab: Vector =
    space === "oklab"
      ? [first, second, third]
      : [
          first,
          second * Math.cos((third * Math.PI) / 180),
          second * Math.sin((third * Math.PI) / 180),
        ];
  const [red, green, blue] = oklabToLinear(lab);
  return [fromLinear(red), fromLinear(green), fromLinear(blue)];
}

/** The hues to interpolate between, the second moved by a turn where the method asks, CSS Color 4 §12.4. */
function fixedHues(
  start: number,
  end: number,
  method: HueMethod,
): readonly [number, number] {
  const difference = end - start;
  if (method === "shorter") {
    if (difference > 180) return [start, end - 360];
    if (difference < -180) return [start, end + 360];
  }
  if (method === "longer") {
    if (difference > 0 && difference < 180) return [start, end - 360];
    if (difference > -180 && difference <= 0) return [start, end + 360];
  }
  if (method === "increasing" && end < start) return [start, end + 360];
  if (method === "decreasing" && start < end) return [start, end - 360];
  return [start, end];
}

function hueBetween(
  first: number | undefined,
  second: number | undefined,
  t: number,
  method: HueMethod,
): number {
  if (first === undefined && second === undefined) return 0;
  if (first === undefined) return second ?? 0;
  if (second === undefined) return first;
  const [start, end] = fixedHues(first, second, method);
  return (((start + (end - start) * t) % 360) + 360) % 360;
}

/**
 * The colour a gradient shows at the fraction `t` of the way from `first` to
 * `second`, as CSS interpolates between two stops: premultiplied by alpha, in
 * `how`'s space. A channel out of the sRGB gamut is left as it falls.
 */
export function interpolate(
  first: Srgb,
  second: Srgb,
  t: number,
  how: Interpolation,
): Srgb {
  const alpha = first.alpha + (second.alpha - first.alpha) * t;
  const [one, two] = [
    coordinates(first, how.space),
    coordinates(second, how.space),
  ];
  const polar = how.space === "oklch";
  const channel = (index: 0 | 1 | 2): number => {
    const [from, to] = [one[index] ?? 0, two[index] ?? 0];
    const premultiplied = from * first.alpha * (1 - t) + to * second.alpha * t;
    return alpha === 0 ? 0 : premultiplied / alpha;
  };
  const coordinatesBetween: Vector = polar
    ? [channel(0), channel(1), hueBetween(one[2], two[2], t, how.hue)]
    : [channel(0), channel(1), channel(2)];
  return { rgb: fromCoordinates(coordinatesBetween, how.space), alpha };
}
