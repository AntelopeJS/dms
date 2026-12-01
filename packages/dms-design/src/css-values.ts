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
  ShadowLayer,
  TypedValue,
} from "./token-values";

/**
 * The family names CSS reads as keywords: generic families and the system
 * font names browsers recognize unquoted. Quoted, they would name a font.
 */
const KEYWORD_FAMILIES = new Set([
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
]);

/** The color spaces CSS writes as their own function; the others go through `color()`. */
const COLOR_FUNCTIONS = new Set<ColorSpace>([
  "hsl",
  "hwb",
  "lab",
  "lch",
  "oklab",
  "oklch",
]);

/** The color spaces whose second and third components CSS writes as percentages. */
const PERCENT_SPACES = new Set<ColorSpace>(["hsl", "hwb"]);

/** A number as CSS text: the shortest text that reads back as the same number, and `0` for negative zero. */
export function formatNumber(value: number): string {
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

function fontFamily(families: readonly string[]): string {
  return families
    .map((family) =>
      KEYWORD_FAMILIES.has(family) ? family : cssString(family),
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

function shadow(layers: readonly ShadowLayer[]): string {
  return layers
    .map((layer) => {
      const lengths = [
        layer.offsetX,
        layer.offsetY,
        layer.blur,
        layer.spread,
      ].map(dimension);
      return `${layer.inset ? "inset " : ""}${lengths.join(" ")} ${color(layer.color)}`;
    })
    .join(", ");
}

/**
 * The CSS text of a token value. The text depends on the value alone, so the
 * same value always gives the same bytes: an sRGB color is an 8-bit hex, or
 * `rgb()` when translucent; a font family is quoted unless CSS reads it as a
 * keyword; a number is its shortest round-trip text; a length keeps its unit,
 * zero included.
 */
export function cssValue(typed: TypedValue): string {
  switch (typed.type) {
    case "color":
      return color(typed.value);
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
      return shadow(typed.value);
    case "strokeStyle":
      return typed.value;
    case "border":
      return `${dimension(typed.value.width)} ${typed.value.style} ${color(typed.value.color)}`;
    case "transition":
      return `${dimension(typed.value.duration)} ${cubicBezier(typed.value.timingFunction)} ${dimension(typed.value.delay)}`;
  }
}

/** The CSS custom property a token compiles to: its path with dots turned to dashes, `ui.bg-muted` to `--ui-bg-muted`. */
export function variableName(path: string): string {
  return `--${path.replaceAll(".", "-")}`;
}
