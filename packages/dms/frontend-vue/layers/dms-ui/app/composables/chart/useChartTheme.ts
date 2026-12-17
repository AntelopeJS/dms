import { ref } from "vue";
import { isString } from "../../../../dms-core/app/utils/type-check";
import type { ChartSeries } from "./types";
const DEFAULT_COLOR_NAME = "primary";
const SAFE_FALLBACK = "var(--ui-primary)";
const MUTED_FALLBACK = "var(--ui-text-muted)";
const HIGHLIGHT_FALLBACK = "var(--ui-text-toned)";
const GRID_FALLBACK = "var(--ui-border)";
const SURFACE_FALLBACK = "var(--ui-bg)";
const FULLY_TRANSPARENT = /^rgba\([^)]*,\s*0\)$/;
const MONO_FONT_FALLBACK = "ui-monospace, monospace";
const MONO_FONT_VARIABLE = "--font-mono";
const LABEL_FONT_VARIABLE = "--font-label";
const OUTLINE_FALLBACK = "var(--ui-border)";
const HEX_PREFIXES = ["#", "rgb", "hsl"];
const SHADE_TOKEN =
  /^(primary|secondary|success|info|warning|error|neutral|accent)-(50|[1-9]00|950)$/;
const CSS_VARIABLE = /^--[\w-]+$/;
const CSS_VARIABLE_FUNCTION = /^var\((--[\w-]+)\)$/;
const COLOR_CHANNEL_MAX = 255;
const PERCENT_SCALE = 100;
const PERCENT_SUFFIX = "%";
/** CSS Color 4 `rgb(R G B / A)`, which Apex cannot parse: it splits on commas. */
const SPACE_SEPARATED_RGB =
  /^rgba?\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+%?)\s*)?\)$/i;
const DEFAULT_PALETTE = [
  "--dms-chart-1",
  "--dms-chart-2",
  "--dms-chart-3",
  "--dms-chart-4",
  "--dms-chart-5",
];

type CssVariableName = Parameters<typeof readCssVariable>[0];

const COLOR_NAME_TO_VAR: Record<
  NonNullable<ChartSeries["color"]>,
  CssVariableName
> = {
  primary: "--ui-primary",
  secondary: "--ui-secondary",
  success: "--ui-success",
  info: "--ui-info",
  warning: "--ui-warning",
  error: "--ui-error",
  neutral: "--ui-text-toned",
  accent: "--ui-primary",
};

function isHexLike(value: string): boolean {
  return HEX_PREFIXES.some((prefix) => value.startsWith(prefix));
}

function alphaValue(alpha: string): number {
  if (!alpha.endsWith(PERCENT_SUFFIX)) return Number(alpha);
  return Number(alpha.slice(0, -PERCENT_SUFFIX.length)) / PERCENT_SCALE;
}

/** Rewrite a space-separated `rgb()` in the comma form Apex reads. */
function toCommaSeparatedRgb(color: string): string {
  const match = SPACE_SEPARATED_RGB.exec(color);
  if (!match) return color;
  const [, red, green, blue, alpha] = match;
  if (alpha === undefined) return `rgb(${red}, ${green}, ${blue})`;
  return `rgba(${red}, ${green}, ${blue}, ${alphaValue(alpha)})`;
}

const probeCache = new Map<string, string>();
const colorCacheGeneration = ref(0);

/**
 * Invalidate what the chart read from the theme (colours, and the chart
 * atom's variables) for a theme change. A computed that read it reads the
 * generation in its cache key, so it recomputes.
 */
export function clearChartColorCache(): void {
  probeCache.clear();
  colorCacheGeneration.value += 1;
}

function toApexColor(color: string, fallback: string): string {
  if (!color || color === "transparent" || FULLY_TRANSPARENT.test(color))
    return fallback;
  if (color.startsWith("rgb")) return color;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) return fallback;
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  if (!alpha) return fallback;

  if (alpha === COLOR_CHANNEL_MAX) return `rgb(${red}, ${green}, ${blue})`;
  return `rgba(${red}, ${green}, ${blue}, ${alpha / COLOR_CHANNEL_MAX})`;
}

/**
 * The root class (light / dark) is part of the cache key: a page without a
 * mounted chart has no theme observer to clear the cache when it flips, so a
 * chart mounted afterwards would otherwise read the other theme's colours.
 */
function themeCacheScope(): string {
  const surface = document.querySelector(DESIGN_SURFACE_SELECTOR)
    ? "surface:"
    : "";
  return `${surface}${document.documentElement?.className ?? ""}`;
}

const DESIGN_SURFACE_SELECTOR = "[data-dms-component-card-body]";

/**
 * The element the colour probe sits in: a card of the mockup's design surface
 * when the page has one, since its variables are scoped to that card and the
 * platform's `:root` values are not the design's.
 */
function probeHost(): Element {
  return document.querySelector(DESIGN_SURFACE_SELECTOR) ?? document.body;
}

function computedBackground(expression: string): string {
  const probe = document.createElement("div");

  probe.style.backgroundColor = expression;
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.pointerEvents = "none";
  const host = probeHost();
  host.appendChild(probe);
  const computed = getComputedStyle(probe).backgroundColor.trim();
  host.removeChild(probe);
  return computed;
}

/**
 * The colour of `var(varName, fallback)` as Apex reads it. A variable that
 * resolves to nothing usable falls back to the colour `fallback` itself
 * resolves to, and only a page with no document keeps `fallback` as written.
 */
function probeCssColor(varName: string, fallback: string): string {
  if (!hasDocumentBody()) return fallback;
  const cacheKey = probeCacheKey("color", `${varName}:${fallback}`);
  const cached = probeCache.get(cacheKey);
  if (cached) return cached;
  const resolved = toApexColor(
    computedBackground(`var(${varName}, ${fallback})`),
    "",
  );
  const final = resolved || toApexColor(computedBackground(fallback), fallback);
  probeCache.set(cacheKey, final);
  return final;
}

function hasDocumentBody(): boolean {
  return typeof document !== "undefined" && !!document.body;
}

function probeCacheKey(kind: string, subject: string): string {
  return `${colorCacheGeneration.value}:${themeCacheScope()}:${kind}:${subject}`;
}

/**
 * What a CSS variable holds where the colour probe sits, or an empty string
 * when it is unset or the page has no document. Read from the probe's host,
 * not the root: a mockup's design surface scopes its variables to a card.
 */
export function readChartVariable(name: string): string {
  if (!hasDocumentBody()) return "";
  const cacheKey = probeCacheKey("variable", name);
  const cached = probeCache.get(cacheKey);
  if (cached !== undefined) return cached;
  const value = getComputedStyle(probeHost()).getPropertyValue(name).trim();
  probeCache.set(cacheKey, value);
  return value;
}

/**
 * A length variable in pixels, or undefined when it is unset or holds no
 * length. `getComputedStyle` does not evaluate the `calc()` of a custom
 * property, so a probe element takes the variable as its width and the width
 * it computes is read back.
 */
export function readChartLength(name: string): number | undefined {
  if (readChartVariable(name) === "") return undefined;
  const cacheKey = probeCacheKey("length", name);
  const cached = probeCache.get(cacheKey);
  if (cached !== undefined) return parseLength(cached);
  const probe = document.createElement("div");
  probe.style.width = `var(${name})`;
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  probe.style.pointerEvents = "none";
  const host = probeHost();
  host.appendChild(probe);
  const computed = getComputedStyle(probe).width.trim();
  host.removeChild(probe);
  probeCache.set(cacheKey, computed);
  return parseLength(computed);
}

function parseLength(computed: string): number | undefined {
  const length = Number.parseFloat(computed);
  return Number.isFinite(length) ? length : undefined;
}

/** A unitless number variable (a percentage of a radius), or undefined. */
export function readChartNumber(name: string): number | undefined {
  const raw = readChartVariable(name);
  if (raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function readCssVariable(name: string, fallback: string): string {
  return probeCssColor(name, fallback);
}

function colorVariable(value: string): string | undefined {
  if (CSS_VARIABLE.test(value)) return value;
  const variable = CSS_VARIABLE_FUNCTION.exec(value);
  if (variable) return variable[1];
  const token = SHADE_TOKEN.exec(value);
  if (!token) {
    return Object.hasOwn(COLOR_NAME_TO_VAR, value)
      ? COLOR_NAME_TO_VAR[value]
      : undefined;
  }
  const scale = token[1] === "accent" ? "primary" : token[1];
  return `--ui-color-${scale}-${token[2]}`;
}

/** Resolve semantic colors, shade tokens and global CSS variables for Apex. */
export function resolveChartColor(value: string | undefined): string {
  const colorName = value ?? DEFAULT_COLOR_NAME;
  if (isHexLike(colorName)) return toCommaSeparatedRgb(colorName);
  const variable = colorVariable(colorName);
  if (!variable) return colorName;
  return readCssVariable(variable, SAFE_FALLBACK);
}

/** Resolve a supplied color list or the unchanged default semantic palette. */
export function resolveChartColors(
  value: Parameters<typeof isString>[0],
): string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => resolveChartColor(String(entry)));
  }
  if (isString(value)) return [resolveChartColor(value)];
  return DEFAULT_PALETTE.map((name) => resolveChartColor(name));
}

export function readThemeMuted(): string {
  return readCssVariable("--ui-text-muted", MUTED_FALLBACK);
}

export function readThemeHighlighted(): string {
  return readCssVariable("--ui-text-highlighted", HIGHLIGHT_FALLBACK);
}

/** Horizontal grid lines (v2 --chart-grid). */
export function readThemeBorder(): string {
  return readCssVariable("--dms-chart-grid", GRID_FALLBACK);
}

/** Axis labels and quiet chart text. */
export function readThemeDimmed(): string {
  return readCssVariable("--ui-text-dimmed", MUTED_FALLBACK);
}

/** Crosshair and other hairlines one notch above the grid. */
export function readThemeBorderAccented(): string {
  return readCssVariable("--ui-border-accented", GRID_FALLBACK);
}

/** Card surface, used to ring markers and separate stacked segments. */
export function readThemeSurface(): string {
  return readCssVariable("--ui-bg", SURFACE_FALLBACK);
}

/** The default border colour: the outline of an outlined series. */
export function readThemeOutline(): string {
  return readCssVariable("--ui-border", OUTLINE_FALLBACK);
}

/** Band behind radial tracks and empty donut rings. */
export function readThemeTrack(): string {
  return readCssVariable("--dms-bg-muted", GRID_FALLBACK);
}

function readFontStack(variable: string): string {
  if (typeof document === "undefined" || !document.documentElement) {
    return MONO_FONT_FALLBACK;
  }
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue?.(variable)
    ?.trim();
  return value || MONO_FONT_FALLBACK;
}

/**
 * The mono font stack for SVG text: Apex writes it into a presentation
 * attribute, which cannot resolve `var()`.
 */
export function readThemeMonoFont(): string {
  return readFontStack(MONO_FONT_VARIABLE);
}

/**
 * The label font stack (`--font-label`: the mono font until a design sets
 * one) for the axis and data labels of a chart, as {@link readThemeMonoFont}
 * reads the mono one.
 */
export function readThemeLabelFont(): string {
  return readFontStack(LABEL_FONT_VARIABLE);
}
