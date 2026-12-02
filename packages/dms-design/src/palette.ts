import type { ColorValue } from "./color";
import { fitSrgb, toOklch } from "./oklch";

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

/**
 * Makes the eleven steps of a palette from one color. The color goes
 * unchanged on `step` when given, else on the step whose lightness is
 * nearest its own, not always on 500, so a near-black or near-white color
 * keeps a full palette. The other steps keep its hue, follow the lightness
 * of a Tailwind palette shifted toward the color, and scale its chroma,
 * lowered where sRGB cannot show it. Lightness falls from 50 to 950.
 */
export function generatePalette(
  color: ColorValue,
  step?: PaletteStep,
): GeneratedPalette {
  const seed = toOklch(color);
  const anchor =
    step === undefined ? nearestStep(seed.l) : PALETTE_STEPS.indexOf(step);
  const shift = seed.l - STEP_LIGHTNESS[anchor];
  const at = (index: number): ColorValue => {
    if (index === anchor) return color;
    const distance = Math.abs(index - anchor) / 10;
    const lightness = Math.min(
      LIGHTEST,
      Math.max(DARKEST, STEP_LIGHTNESS[index] + shift * (1 - distance)),
    );
    const gain = Math.min(
      MAX_CHROMA_GAIN,
      STEP_CHROMA[index] / STEP_CHROMA[anchor],
    );
    const fitted = fitSrgb({ l: lightness, c: seed.c * gain, h: seed.h });
    return {
      colorSpace: "oklch",
      components: [
        rounded(fitted.l, 4),
        Math.floor(fitted.c * 1e4) / 1e4,
        rounded(fitted.h, 2) % 360,
      ],
    };
  };
  return {
    anchor: PALETTE_STEPS[anchor],
    steps: {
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
    },
  };
}
