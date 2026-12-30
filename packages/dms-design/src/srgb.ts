import type { ColorValue } from "./color";
import {
  each,
  hslToSrgb,
  hwbToSrgb,
  linearToSrgb,
  numeric,
  srgbToLinear,
  TO_XYZ,
  type Vector,
  xyzToLinearSrgb,
} from "./oklch";

/** A color in gamma-encoded sRGB, red, green and blue unclipped, with its alpha. */
export interface Srgb {
  readonly rgb: Vector;
  readonly alpha: number;
}

function gammaSrgb(color: ColorValue): Vector {
  const [first, second, third] = color.components.map(numeric);
  const vector: Vector = [first, second, third];
  switch (color.colorSpace) {
    case "srgb":
      return vector;
    case "hsl":
      return hslToSrgb(vector);
    case "hwb":
      return hwbToSrgb(vector);
    case "srgb-linear":
      return each(vector, linearToSrgb);
    default:
      return each(
        xyzToLinearSrgb(TO_XYZ[color.colorSpace](vector)),
        linearToSrgb,
      );
  }
}

function fromHex(hex: string): Vector {
  const [red, green, blue] = [1, 3, 5].map(
    (index) => parseInt(hex.slice(index, index + 2), 16) / 255,
  );
  return [red ?? 0, green ?? 0, blue ?? 0];
}

/**
 * A DTCG color in sRGB: its own components when it is sRGB, its `hex`
 * fallback when another color space has one, or else the CSS Color 4
 * conversion of its components, a missing (`none`) component read as 0.
 */
export function toSrgb(color: ColorValue): Srgb {
  const alpha = color.alpha ?? 1;
  if (color.colorSpace !== "srgb" && color.hex !== undefined) {
    return { rgb: fromHex(color.hex), alpha };
  }
  return { rgb: gammaSrgb(color), alpha };
}

function byte(value: number): number {
  return Math.round(Math.min(1, Math.max(0, value)) * 255);
}

/**
 * The text an e-mail client reads: `#rrggbb` when opaque, or else
 * `rgba(r, g, b, a)`. A channel out of the sRGB gamut is clipped.
 */
export function formatSrgb({ rgb, alpha }: Srgb): string {
  const bytes = rgb.map(byte);
  if (alpha >= 1) {
    return `#${bytes.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
  }
  const opacity = Number(Math.max(0, alpha).toFixed(3));
  return `rgba(${bytes.join(", ")}, ${opacity})`;
}

const HEX = /^#[\da-f]{6}$/iu;
const RGBA =
  /^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*(?:,\s*(\d*\.?\d+)\s*)?\)$/iu;
const NAMED = new Map<string, Srgb>([
  ["black", { rgb: [0, 0, 0], alpha: 1 }],
  ["white", { rgb: [1, 1, 1], alpha: 1 }],
  ["transparent", { rgb: [0, 0, 0], alpha: 0 }],
]);

/** The sRGB color of `text` written as {@link formatSrgb} writes it, or `black`, `white` or `transparent`. */
export function parseSrgb(text: string): Srgb | undefined {
  const trimmed = text.trim();
  const named = NAMED.get(trimmed.toLowerCase());
  if (named !== undefined) return named;
  if (HEX.test(trimmed)) return { rgb: fromHex(trimmed), alpha: 1 };
  const [, red, green, blue, alpha] = RGBA.exec(trimmed) ?? [];
  if (red === undefined || green === undefined || blue === undefined) {
    return undefined;
  }
  return {
    rgb: [Number(red) / 255, Number(green) / 255, Number(blue) / 255],
    alpha: alpha === undefined ? 1 : Math.min(1, Number(alpha)),
  };
}

/** One side of a `color-mix()`: a color and its percentage, when written. */
export interface MixPart {
  readonly color: Srgb;
  readonly percent?: number;
}

/**
 * `color-mix(in srgb, first, second)` as CSS Color 5 defines it: the
 * percentages normalized to a sum of 100 (a smaller sum also scales the
 * alpha), then a premultiplied interpolation. `undefined` when the
 * percentages sum to 0 or one lies outside 0 to 100.
 */
export function mixSrgb(first: MixPart, second: MixPart): Srgb | undefined {
  const firstPercent = first.percent ?? 100 - (second.percent ?? 50);
  const secondPercent = second.percent ?? 100 - firstPercent;
  const sum = firstPercent + secondPercent;
  const percents = [firstPercent, secondPercent];
  if (sum <= 0 || percents.some((percent) => percent < 0 || percent > 100)) {
    return undefined;
  }
  const weights = [firstPercent / sum, secondPercent / sum] as const;
  const alpha =
    first.color.alpha * weights[0] + second.color.alpha * weights[1];
  const premultiplied = (index: 0 | 1 | 2): number =>
    first.color.rgb[index] * first.color.alpha * weights[0] +
    second.color.rgb[index] * second.color.alpha * weights[1];
  const unpremultiplied = (index: 0 | 1 | 2): number =>
    alpha === 0 ? 0 : premultiplied(index) / alpha;
  return {
    rgb: [unpremultiplied(0), unpremultiplied(1), unpremultiplied(2)],
    alpha: alpha * Math.min(1, sum / 100),
  };
}

/**
 * `top` drawn over `bottom`, source over, in gamma-encoded sRGB as CSS
 * composites. Nothing over nothing is transparent black.
 */
export function compositeOver(top: Srgb, bottom: Srgb): Srgb {
  const alpha = top.alpha + bottom.alpha * (1 - top.alpha);
  if (alpha === 0) return { rgb: [0, 0, 0], alpha: 0 };
  const channel = (index: 0 | 1 | 2): number =>
    (top.rgb[index] * top.alpha +
      bottom.rgb[index] * bottom.alpha * (1 - top.alpha)) /
    alpha;
  return { rgb: [channel(0), channel(1), channel(2)], alpha };
}

/** The relative luminance of `color` as WCAG 2 defines it, its alpha ignored and a channel out of the gamut clipped. */
export function luminance({ rgb }: Srgb): number {
  const [red, green, blue] = each(rgb, (value) =>
    srgbToLinear(Math.min(1, Math.max(0, value))),
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrastRatio(first: Srgb, second: Srgb): number {
  const luminances = [luminance(first), luminance(second)];
  return (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05);
}
