import {
  each,
  linearSrgbToOklab,
  linearToSrgb,
  oklabToLinearSrgb,
  polar,
  srgbToLinear,
  type Vector,
} from "./oklch";
import type { Srgb } from "./srgb";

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

const POWERLESS = 1e-4;

function coordinates(
  { rgb }: Srgb,
  space: Space,
): readonly [number, number, number | undefined] {
  if (space === "srgb") return rgb;
  const linear = each(rgb, srgbToLinear);
  if (space === "srgb-linear") return linear;
  const [lightness, a, b] = linearSrgbToOklab(linear);
  if (space === "oklab") return [lightness, a, b];
  const chroma = Math.hypot(a, b);
  const hue = (Math.atan2(b, a) * 180) / Math.PI;
  return [
    lightness,
    chroma,
    chroma < POWERLESS ? undefined : (hue + 360) % 360,
  ];
}

function fromCoordinates(vector: Vector, space: Space): Vector {
  if (space === "srgb") return vector;
  if (space === "srgb-linear") return each(vector, linearToSrgb);
  const lab = space === "oklab" ? vector : polar(vector);
  return each(oklabToLinearSrgb(lab), linearToSrgb);
}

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
