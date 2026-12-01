/** The color spaces of the DTCG color module. */
export const COLOR_SPACES = [
  "srgb",
  "srgb-linear",
  "hsl",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
  "display-p3",
  "a98-rgb",
  "prophoto-rgb",
  "rec2020",
  "xyz-d65",
  "xyz-d50",
] as const;

/** One of {@link COLOR_SPACES}. */
export type ColorSpace = (typeof COLOR_SPACES)[number];

/** A color component: a number, or `none` when the component does not apply. */
export type ColorComponent = number | "none";

/** A DTCG color: three components in `colorSpace`, an alpha (1 when absent) and an optional six-digit hex fallback. */
export interface ColorValue {
  readonly colorSpace: ColorSpace;
  readonly components: readonly [
    ColorComponent,
    ColorComponent,
    ColorComponent,
  ];
  readonly alpha?: number;
  readonly hex?: string;
}

interface Bound {
  readonly low: number;
  readonly high: number;
  readonly highExcluded: boolean;
}

const UNIT: Bound = { low: 0, high: 1, highExcluded: false };
const PERCENT: Bound = { low: 0, high: 100, highExcluded: false };
const HUE: Bound = { low: 0, high: 360, highExcluded: true };
const CHROMA: Bound = { low: 0, high: Infinity, highExcluded: false };
const FREE: Bound = { low: -Infinity, high: Infinity, highExcluded: false };
const RGB: readonly [Bound, Bound, Bound] = [UNIT, UNIT, UNIT];

/** The range of each component, by color space, from the table of the DTCG color module. */
const BOUNDS: Readonly<Record<ColorSpace, readonly [Bound, Bound, Bound]>> = {
  srgb: RGB,
  "srgb-linear": RGB,
  hsl: [HUE, PERCENT, PERCENT],
  hwb: [HUE, PERCENT, PERCENT],
  lab: [PERCENT, FREE, FREE],
  lch: [PERCENT, CHROMA, HUE],
  oklab: [UNIT, FREE, FREE],
  oklch: [UNIT, CHROMA, HUE],
  "display-p3": RGB,
  "a98-rgb": RGB,
  "prophoto-rgb": RGB,
  rec2020: RGB,
  "xyz-d65": RGB,
  "xyz-d50": RGB,
};

function outOfBound(
  component: number,
  { low, high, highExcluded }: Bound,
): boolean {
  return (
    component < low || component > high || (highExcluded && component === high)
  );
}

/** Why a component of `color` lies outside the range of its color space, or undefined when every one fits. */
export function componentRangeError(color: ColorValue): string | undefined {
  const bounds = BOUNDS[color.colorSpace];
  for (const [index, component] of color.components.entries()) {
    const range = bounds[index];
    if (component !== "none" && outOfBound(component, range)) {
      const close = range.highExcluded ? ")" : "]";
      return `component ${index + 1} of a ${color.colorSpace} color must lie in [${range.low}, ${range.high}${close}`;
    }
  }
  return undefined;
}

function channel(component: ColorComponent): number {
  return Math.round((component === "none" ? 0 : component) * 255);
}

/** The 8-bit red, green and blue of an sRGB color; `none` counts as 0. */
export function srgbChannels(
  components: ColorValue["components"],
): readonly [number, number, number] {
  return [
    channel(components[0]),
    channel(components[1]),
    channel(components[2]),
  ];
}

/** The lowercase six-digit hex of an sRGB color. */
export function srgbHex(components: ColorValue["components"]): string {
  const digits = srgbChannels(components).map((value) =>
    value.toString(16).padStart(2, "0"),
  );
  return `#${digits.join("")}`;
}
