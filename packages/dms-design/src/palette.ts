import type { ColorValue } from "./color";
import { fitSrgb, type Oklch, toOklch } from "./oklch";
import { formatSrgb, toSrgb } from "./srgb";

/** The steps of a palette, the Tailwind scale: `color.<palette>.<step>`. */
export const PALETTE_STEPS = [
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
  "950",
] as const;

/** One of {@link PALETTE_STEPS}. */
export type PaletteStep = (typeof PALETTE_STEPS)[number];

/** A palette made from one color: the color on its step, the ten others in OKLCH. */
export interface GeneratedPalette {
  /** The step that holds the given color: the one asked, else the one nearest its lightness. */
  readonly anchor: PaletteStep;
  readonly steps: Readonly<Record<PaletteStep, ColorValue>>;
}

const STEP_LIGHTNESS = [
  0.975, 0.94, 0.88, 0.8, 0.7, 0.6, 0.5, 0.42, 0.35, 0.28, 0.2,
] as const;
const STEP_CHROMA = [
  0.12, 0.25, 0.45, 0.7, 0.9, 1, 0.95, 0.85, 0.72, 0.58, 0.45,
] as const;
const MAX_CHROMA_GAIN = 1.2;
const DARKEST = 0.12;
const LIGHTEST = 0.985;

function rounded(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function nearestStep(lightness: number): number {
  let nearest = 0;
  for (const [index, target] of STEP_LIGHTNESS.entries()) {
    if (
      Math.abs(target - lightness) <
      Math.abs(STEP_LIGHTNESS[nearest] - lightness)
    )
      nearest = index;
  }
  return nearest;
}

function curveLightness(seed: number, anchor: number, index: number): number {
  const shift = seed - STEP_LIGHTNESS[anchor];
  const distance = Math.abs(index - anchor) / 10;
  return STEP_LIGHTNESS[index] + shift * (1 - distance);
}

function onCurve(seed: Oklch, anchor: number, index: number): Oklch {
  const lightness = curveLightness(seed.l, anchor, index);
  const gain = Math.min(
    MAX_CHROMA_GAIN,
    STEP_CHROMA[index] / STEP_CHROMA[anchor],
  );
  return {
    l: rounded(Math.min(LIGHTEST, Math.max(DARKEST, lightness)), 4),
    c: seed.c * gain,
    h: seed.h,
  };
}

function colorOf(oklch: Oklch): ColorValue {
  const fitted = fitSrgb(oklch);
  return {
    colorSpace: "oklch",
    components: [
      fitted.l,
      Math.floor(fitted.c * 1e4) / 1e4,
      rounded(fitted.h, 2) % 360,
    ],
  };
}

function stepsOf(
  at: (index: number) => ColorValue,
): Record<PaletteStep, ColorValue> {
  return {
    50: at(0),
    100: at(1),
    200: at(2),
    300: at(3),
    400: at(4),
    500: at(5),
    600: at(6),
    700: at(7),
    800: at(8),
    900: at(9),
    950: at(10),
  };
}

/**
 * Makes the eleven steps of a palette from one color. The color goes
 * unchanged on the step whose lightness is nearest its own, not always on
 * 500, so a near-black or near-white color keeps a full palette. The other
 * steps keep its hue, follow the lightness of a Tailwind palette shifted
 * toward the color, and scale its chroma, lowered where sRGB cannot show it.
 * Lightness falls from 50 to 950.
 */
export function generatePalette(color: ColorValue): GeneratedPalette {
  const seed = toOklch(color);
  const anchor = nearestStep(seed.l);
  return {
    anchor: PALETTE_STEPS[anchor],
    steps: stepsOf((index) =>
      index === anchor ? color : colorOf(onCurve(seed, anchor, index)),
    ),
  };
}

interface GivenStep {
  readonly index: number;
  readonly oklch: Oklch;
}

function between(lighter: GivenStep, darker: GivenStep, index: number): Oklch {
  const span = STEP_LIGHTNESS[lighter.index] - STEP_LIGHTNESS[darker.index];
  const progress =
    (STEP_LIGHTNESS[lighter.index] - STEP_LIGHTNESS[index]) / span;
  const mix = (from: number, to: number) => from + (to - from) * progress;
  const relative = (step: GivenStep) => step.oklch.c / STEP_CHROMA[step.index];
  const axis = (step: GivenStep, along: (radians: number) => number) =>
    step.oklch.c * along((step.oklch.h * Math.PI) / 180);
  const a = mix(axis(lighter, Math.cos), axis(darker, Math.cos));
  const b = mix(axis(lighter, Math.sin), axis(darker, Math.sin));
  const bounds = [lighter.oklch.l, darker.oklch.l];
  return {
    l: Math.min(
      Math.max(...bounds),
      Math.max(
        Math.min(...bounds),
        rounded(mix(lighter.oklch.l, darker.oklch.l), 4),
      ),
    ),
    c: STEP_CHROMA[index] * mix(relative(lighter), relative(darker)),
    h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
  };
}

function beyond(edge: GivenStep, index: number): Oklch {
  const lighter = index < edge.index;
  const [end, bound] = lighter ? [0, LIGHTEST] : [10, DARKEST];
  const span = STEP_LIGHTNESS[edge.index] - STEP_LIGHTNESS[end];
  const share = Math.abs(span) / (STEP_LIGHTNESS[0] - STEP_LIGHTNESS[10]);
  const reach = edge.oklch.l + (bound - edge.oklch.l) * share;
  const curve = Math.min(
    LIGHTEST,
    Math.max(DARKEST, curveLightness(edge.oklch.l, edge.index, end)),
  );
  const far = lighter ? Math.max(curve, reach) : Math.min(curve, reach);
  const progress = (STEP_LIGHTNESS[edge.index] - STEP_LIGHTNESS[index]) / span;
  return {
    ...onCurve(edge.oklch, edge.index, index),
    l: rounded(edge.oklch.l + (far - edge.oklch.l) * progress, 4),
  };
}

/**
 * Makes the missing steps of a palette from the given ones, which stay
 * unchanged. A step between two given steps takes lightness, chroma and hue
 * between theirs along the Tailwind curve; a step past them follows that
 * curve toward the end {@link generatePalette} gives, never crossing its
 * neighbour. Returns `undefined` when no step is given.
 */
export function completePalette(
  given: ReadonlyMap<PaletteStep, ColorValue>,
): Readonly<Record<PaletteStep, ColorValue>> | undefined {
  const known = PALETTE_STEPS.flatMap((step, index) => {
    const color = given.get(step);
    return color === undefined ? [] : [{ index, oklch: toOklch(color) }];
  });
  const lightest = known.at(0);
  const darkest = known.at(-1);
  if (lightest === undefined || darkest === undefined) return undefined;
  const points = PALETTE_STEPS.slice(0, lightest.index).map((_, index) =>
    beyond(lightest, index),
  );
  points.push(lightest.oklch);
  for (const [position, darker] of known.slice(1).entries()) {
    const lighter = known[position];
    for (let index = lighter.index + 1; index < darker.index; index++)
      points.push(between(lighter, darker, index));
    points.push(darker.oklch);
  }
  for (let index = darkest.index + 1; index < PALETTE_STEPS.length; index++)
    points.push(beyond(darkest, index));
  for (let index = lightest.index - 1; index >= 0; index--)
    points[index] = {
      ...points[index],
      l: Math.max(points[index].l, points[index + 1].l),
    };
  for (let index = darkest.index + 1; index < points.length; index++)
    points[index] = {
      ...points[index],
      l: Math.min(points[index].l, points[index - 1].l),
    };
  return stepsOf(
    (index) => given.get(PALETTE_STEPS[index]) ?? colorOf(points[index]),
  );
}

/** How far, in OKLCH degrees, the secondary color a seed derives turns from the seed's hue. */
export const SECONDARY_HUE_SHIFT = 60;

/** The highest OKLCH chroma of a neutral palette made from a color: Tailwind's tinted greys stay under it. */
export const NEUTRAL_MAX_CHROMA = 0.03;

/** `color` with its OKLCH hue turned by {@link SECONDARY_HUE_SHIFT}, its lightness and chroma kept: the secondary a seed derives. */
export function secondaryColor(color: ColorValue): ColorValue {
  const seed = toOklch(color);
  return colorOf({ ...seed, h: (seed.h + SECONDARY_HUE_SHIFT) % 360 });
}

function capped(color: ColorValue): ColorValue {
  const oklch = toOklch(color);
  return oklch.c > NEUTRAL_MAX_CHROMA
    ? colorOf({ ...oklch, c: NEUTRAL_MAX_CHROMA })
    : color;
}

/**
 * Makes a neutral palette from one color: {@link generatePalette} of the
 * color with every step's chroma capped at {@link NEUTRAL_MAX_CHROMA}, so a
 * saturated color gives a tinted grey. The color stays unchanged on its
 * step only when its own chroma is under the cap.
 */
export function generateNeutralPalette(color: ColorValue): GeneratedPalette {
  const { anchor, steps } = generatePalette(capped(color));
  return {
    anchor,
    steps: stepsOf((index) => capped(steps[PALETTE_STEPS[index]])),
  };
}

/** `color` as `#rrggbb`, its channels out of the sRGB gamut clipped and its alpha dropped. */
export function hexColor(color: ColorValue): string {
  return formatSrgb({ ...toSrgb(color), alpha: 1 });
}
