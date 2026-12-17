import {
  type ColorSpace,
  type ColorValue,
  srgbChannels,
  srgbHex,
} from "./color";
import type {
  CubicBezierValue,
  DimensionValue,
  DurationValue,
  GradientStop,
  ShadowLayer,
  TypedValue,
} from "./token-values";

/**
 * The family names CSS reads as keywords, in any case: generic families and
 * the system font names browsers recognize unquoted. Quoted, they would name
 * a font.
 */
const KEYWORD_FAMILIES = new Map(
  [
    "serif",
    "sans-serif",
    "monospace",
    "cursive",
    "fantasy",
    "system-ui",
    "ui-serif",
    "ui-sans-serif",
    "ui-monospace",
    "ui-rounded",
    "emoji",
    "math",
    "fangsong",
    "-apple-system",
    "BlinkMacSystemFont",
  ].map((keyword) => [keyword.toLowerCase(), keyword]),
);

const COLOR_FUNCTIONS = new Set<ColorSpace>([
  "hsl",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
]);

const PERCENT_SPACES = new Set<ColorSpace>(["hsl", "hwb"]);

function formatNumber(value: number): string {
  return Object.is(value, -0) ? "0" : String(value);
}

function dimension({ value, unit }: DimensionValue | DurationValue): string {
  return `${formatNumber(value)}${unit}`;
}

function cssString(text: string): string {
  const escaped = text
    .replaceAll(/["\\]/gu, (character) => `\\${character}`)
    .replaceAll(
      /\p{Cc}/gu,
      (character) => `\\${character.codePointAt(0)?.toString(16) ?? ""} `,
    );
  return `"${escaped}"`;
}

/** Whether CSS reads the family name as a keyword rather than a font: a generic family or a system font name. */
export function isKeywordFamily(family: string): boolean {
  return KEYWORD_FAMILIES.has(family.toLowerCase());
}

function fontFamily(families: readonly string[]): string {
  return families
    .map(
      (family) =>
        KEYWORD_FAMILIES.get(family.toLowerCase()) ?? cssString(family),
    )
    .join(", ");
}

function color({ colorSpace, components, alpha = 1 }: ColorValue): string {
  if (colorSpace === "srgb") {
    return alpha === 1
      ? srgbHex(components)
      : `rgb(${srgbChannels(components).join(" ")} / ${formatNumber(alpha)})`;
  }
  const parts = components.map((component, index) => {
    if (component === "none") return "none";
    const text = formatNumber(component);
    return PERCENT_SPACES.has(colorSpace) && index > 0 ? `${text}%` : text;
  });
  const opacity = alpha === 1 ? "" : ` / ${formatNumber(alpha)}`;
  return COLOR_FUNCTIONS.has(colorSpace)
    ? `${colorSpace}(${parts.join(" ")}${opacity})`
    : `color(${colorSpace} ${parts.join(" ")}${opacity})`;
}

function cubicBezier(points: CubicBezierValue): string {
  return `cubic-bezier(${points.map(formatNumber).join(", ")})`;
}

function shadow(layers: readonly ShadowLayer[], colorText: ColorText): string {
  return layers
    .map((layer) => {
      const lengths = [
        layer.offsetX,
        layer.offsetY,
        layer.blur,
        layer.spread,
      ].map(dimension);
      return `${layer.inset ? "inset " : ""}${lengths.join(" ")} ${colorText(layer.color)}`;
    })
    .join(", ");
}

/**
 * The percent a gradient position 0 to 1 is, as the shortest exact text:
 * the digits of the number moved two places, never a product that rounds
 * (0.07 gives `7`, not 7.000000000000001).
 */
function percentText(position: number): string {
  const [mantissa = "0", exponent = "0"] = String(position).split("e");
  const [whole = "0", fraction = ""] = mantissa.split(".");
  const digits = `${whole}${fraction}`;
  const point = whole.length + Number(exponent) + 2;
  const shifted =
    point <= 0
      ? `0.${"0".repeat(-point)}${digits}`
      : point >= digits.length
        ? `${digits}${"0".repeat(point - digits.length)}`
        : `${digits.slice(0, point)}.${digits.slice(point)}`;
  const [integer = "", decimals = ""] = shifted.split(".");
  const trimmed = integer.replace(/^0+(?=\d)/u, "");
  const kept = decimals.replace(/0+$/u, "");
  return kept === "" ? trimmed : `${trimmed}.${kept}`;
}

/** The stops of a gradient as CSS: each colour and its percent, which the place that draws the gradient puts after its shape. */
function gradient(
  stops: readonly GradientStop[],
  colorText: ColorText,
): string {
  return stops
    .map((stop) => `${colorText(stop.color)} ${percentText(stop.position)}%`)
    .join(", ");
}

type ColorText = (value: ColorValue) => string;

export function cssValue(
  typed: TypedValue,
  colorText: ColorText = color,
): string {
  switch (typed.type) {
    case "color":
      return colorText(typed.value);
    case "dimension":
    case "duration":
      return dimension(typed.value);
    case "fontFamily":
      return fontFamily(typed.value);
    case "fontWeight":
    case "number":
      return formatNumber(typed.value);
    case "cubicBezier":
      return cubicBezier(typed.value);
    case "shadow":
      return shadow(typed.value, colorText);
    case "strokeStyle":
      return typed.value;
    case "border":
      return `${dimension(typed.value.width)} ${typed.value.style} ${colorText(typed.value.color)}`;
    case "transition":
      return `${dimension(typed.value.duration)} ${cubicBezier(typed.value.timingFunction)} ${dimension(typed.value.delay)}`;
    case "gradient":
      return gradient(typed.value, colorText);
  }
}

/** The CSS custom property a token compiles to: its path with dots turned to dashes, `ui.bg-muted` to `--ui-bg-muted`. */
export function variableName(path: string): string {
  return `--${path.replaceAll(".", "-")}`;
}
