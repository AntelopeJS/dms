import type { ColorComponent, ColorValue } from "./color";

type Vector = readonly [number, number, number];
type Matrix = readonly [Vector, Vector, Vector];

/** A color in gamma-encoded sRGB, red, green and blue unclipped, with its alpha. */
export interface Srgb {
  readonly rgb: Vector;
  readonly alpha: number;
}

const XYZ_TO_LINEAR_SRGB: Matrix = [
  [12831 / 3959, -329 / 214, -1974 / 3959],
  [-851781 / 878810, 1648619 / 878810, 36519 / 878810],
  [705 / 12673, -2585 / 12673, 705 / 667],
];
const LINEAR_P3_TO_XYZ: Matrix = [
  [608311 / 1250200, 189793 / 714400, 198249 / 1000160],
  [35783 / 156275, 247089 / 357200, 198249 / 2500400],
  [0, 32229 / 714400, 5220557 / 5000800],
];
const LINEAR_A98_TO_XYZ: Matrix = [
  [573536 / 994567, 263643 / 1420810, 187206 / 994567],
  [591459 / 1989134, 6239551 / 9945670, 374412 / 4972835],
  [53769 / 1989134, 351524 / 4972835, 4929758 / 4972835],
];
const LINEAR_REC2020_TO_XYZ: Matrix = [
  [63426534 / 99577255, 20160776 / 139408157, 47086771 / 278816314],
  [26158966 / 99577255, 472592308 / 697040785, 8267143 / 139408157],
  [0, 19567812 / 697040785, 295819943 / 278816314],
];
const LINEAR_PROPHOTO_TO_XYZ_D50: Matrix = [
  [0.7977666449006423, 0.13518129740053308, 0.0313477341283922],
  [0.2880748288194013, 0.711835234241873, 0.00008993693872564],
  [0, 0, 0.8251046025104602],
];
const D50_TO_D65: Matrix = [
  [0.955473421488075, -0.02309845494876471, 0.06325924320057072],
  [-0.0283697093338637, 1.0099953980813041, 0.021041441191917323],
  [0.012314014864481998, -0.020507649298898964, 1.330365926242124],
];
const OKLAB_TO_LMS: Matrix = [
  [1, 0.3963377773761749, 0.2158037573099136],
  [1, -0.1055613458156586, -0.0638541728258133],
  [1, -0.0894841775298119, -1.2914855480194092],
];
const LMS_TO_XYZ: Matrix = [
  [1.2268798758459243, -0.5578149944602171, 0.2813910456659647],
  [-0.0405757452148008, 1.112286803280317, -0.0717110580655164],
  [-0.0763729366746601, -0.4214933324022432, 1.5869240198367816],
];
const D50_WHITE: Vector = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
const LAB_KAPPA = 24389 / 27;
const LAB_EPSILON = 216 / 24389;
const REC2020_ALPHA = 1.09929682680944;
const REC2020_BETA = 0.018053968510807;

function multiply(matrix: Matrix, [x, y, z]: Vector): Vector {
  const [first, second, third] = matrix.map(
    ([a, b, c]) => a * x + b * y + c * z,
  );
  return [first ?? 0, second ?? 0, third ?? 0];
}

function each(vector: Vector, transfer: (value: number) => number): Vector {
  return [transfer(vector[0]), transfer(vector[1]), transfer(vector[2])];
}

function srgbToLinear(value: number): number {
  const magnitude = Math.abs(value);
  return magnitude <= 0.04045
    ? value / 12.92
    : Math.sign(value) * ((magnitude + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(value: number): number {
  const magnitude = Math.abs(value);
  return magnitude > 0.0031308
    ? Math.sign(value) * (1.055 * magnitude ** (1 / 2.4) - 0.055)
    : 12.92 * value;
}

function a98ToLinear(value: number): number {
  return Math.sign(value) * Math.abs(value) ** (563 / 256);
}

function prophotoToLinear(value: number): number {
  const magnitude = Math.abs(value);
  return magnitude <= 16 / 512
    ? value / 16
    : Math.sign(value) * magnitude ** 1.8;
}

function rec2020ToLinear(value: number): number {
  const magnitude = Math.abs(value);
  return magnitude < REC2020_BETA * 4.5
    ? value / 4.5
    : Math.sign(value) *
        ((magnitude + REC2020_ALPHA - 1) / REC2020_ALPHA) ** (1 / 0.45);
}

function labToXyzD50([lightness, a, b]: Vector): Vector {
  const fy = (lightness + 16) / 116;
  const fx = a / 500 + fy;
  const fz = fy - b / 200;
  const x = fx ** 3 > LAB_EPSILON ? fx ** 3 : (116 * fx - 16) / LAB_KAPPA;
  const y =
    lightness > LAB_KAPPA * LAB_EPSILON ? fy ** 3 : lightness / LAB_KAPPA;
  const z = fz ** 3 > LAB_EPSILON ? fz ** 3 : (116 * fz - 16) / LAB_KAPPA;
  return [x * D50_WHITE[0], y * D50_WHITE[1], z * D50_WHITE[2]];
}

function oklabToXyz(oklab: Vector): Vector {
  return multiply(
    LMS_TO_XYZ,
    each(multiply(OKLAB_TO_LMS, oklab), (value) => value ** 3),
  );
}

function rectangular([lightness, chroma, hue]: Vector): Vector {
  const radians = (hue * Math.PI) / 180;
  return [lightness, chroma * Math.cos(radians), chroma * Math.sin(radians)];
}

function hslToSrgb([hue, saturation, lightness]: Vector): Vector {
  const s = saturation / 100;
  const l = lightness / 100;
  const channel = (offset: number): number => {
    const k = (offset + hue / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

function hwbToSrgb([hue, whiteness, blackness]: Vector): Vector {
  const white = whiteness / 100;
  const black = blackness / 100;
  if (white + black >= 1) {
    const gray = white / (white + black);
    return [gray, gray, gray];
  }
  return each(
    hslToSrgb([hue, 100, 50]),
    (value) => value * (1 - white - black) + white,
  );
}

function fromXyz(xyz: Vector): Vector {
  return each(multiply(XYZ_TO_LINEAR_SRGB, xyz), linearToSrgb);
}

function gammaSrgb(color: ColorValue): Vector {
  const components = color.components.map((component: ColorComponent) =>
    component === "none" ? 0 : component,
  );
  const vector: Vector = [
    components[0] ?? 0,
    components[1] ?? 0,
    components[2] ?? 0,
  ];
  switch (color.colorSpace) {
    case "srgb":
      return vector;
    case "hsl":
      return hslToSrgb(vector);
    case "hwb":
      return hwbToSrgb(vector);
    case "srgb-linear":
      return each(vector, linearToSrgb);
    case "display-p3":
      return fromXyz(multiply(LINEAR_P3_TO_XYZ, each(vector, srgbToLinear)));
    case "a98-rgb":
      return fromXyz(multiply(LINEAR_A98_TO_XYZ, each(vector, a98ToLinear)));
    case "prophoto-rgb":
      return fromXyz(
        multiply(
          D50_TO_D65,
          multiply(LINEAR_PROPHOTO_TO_XYZ_D50, each(vector, prophotoToLinear)),
        ),
      );
    case "rec2020":
      return fromXyz(
        multiply(LINEAR_REC2020_TO_XYZ, each(vector, rec2020ToLinear)),
      );
    case "xyz-d65":
      return fromXyz(vector);
    case "xyz-d50":
      return fromXyz(multiply(D50_TO_D65, vector));
    case "lab":
      return fromXyz(multiply(D50_TO_D65, labToXyzD50(vector)));
    case "lch":
      return fromXyz(multiply(D50_TO_D65, labToXyzD50(rectangular(vector))));
    case "oklab":
      return fromXyz(oklabToXyz(vector));
    case "oklch":
      return fromXyz(oklabToXyz(rectangular(vector)));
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
