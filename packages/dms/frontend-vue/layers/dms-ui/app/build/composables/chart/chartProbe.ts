import { ref } from "vue";

/** The stack the chart's text draws in on a page that defines no font variable. */
export const MONO_FONT_FALLBACK = "ui-monospace, monospace";
const FULLY_TRANSPARENT = /^rgba\([^)]*,\s*0\)$/;
const COLOR_CHANNEL_MAX = 255;
const DESIGN_SURFACE_SELECTOR = "[data-dms-component-card-body]";

const probeCache = new Map<string, string>();
const colorCacheGeneration = ref(0);

/**
 * Forget what the chart read from the theme (colours, and the chart atom's
 * variables). A computed that read it reads the generation in its cache key,
 * so it recomputes.
 */
export function resetChartProbes(): void {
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

/**
 * The element the probes sit in: a card of the mockup's design surface when
 * the page has one, since its variables are scoped to that card and the
 * platform's `:root` values are not the design's.
 */
function probeHost(): Element {
  return document.querySelector(DESIGN_SURFACE_SELECTOR) ?? document.body;
}

let sharedProbe: { host: Element; element: HTMLElement } | undefined;

/**
 * The element whose styles answer the reads. The browser styles the page again
 * for each element added to it, so the reads of one task, those of every chart
 * a render draws, share one that leaves the page once the task ends. It is not
 * rendered.
 */
function probeElement(): HTMLElement {
  const host = probeHost();
  if (sharedProbe?.host === host) return sharedProbe.element;
  const element = document.createElement("div");
  element.style.display = "none";
  host.appendChild(element);
  const probe = { host, element };
  sharedProbe = probe;
  queueMicrotask(() => {
    element.remove();
    if (sharedProbe === probe) sharedProbe = undefined;
  });
  return element;
}

function computedBackground(expression: string): string {
  const probe = probeElement();
  probe.style.backgroundColor = expression;
  return getComputedStyle(probe).backgroundColor.trim();
}

function hasDocumentBody(): boolean {
  return typeof document !== "undefined" && !!document.body;
}

function probeCacheKey(kind: string, subject: string): string {
  return `${colorCacheGeneration.value}:${themeCacheScope()}:${kind}:${subject}`;
}

/**
 * The colour of `var(varName, fallback)` as Apex reads it. A variable that
 * resolves to nothing usable falls back to the colour `fallback` itself
 * resolves to, and only a page with no document keeps `fallback` as written.
 */
export function probeCssColor(varName: string, fallback: string): string {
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

function parseLength(computed: string): number | undefined {
  const length = Number.parseFloat(computed);
  return Number.isFinite(length) ? length : undefined;
}

/**
 * A length variable in pixels, or undefined when it is unset or holds no
 * length. `getComputedStyle` does not evaluate the `calc()` of a custom
 * property, so a probe element takes the variable as its width and the width
 * it computes is read back. The probe is not rendered, so the browser answers
 * with the computed width: pixels for a length, `auto` for a value that is
 * none. A laid-out probe would answer the used width of `0px` for the latter,
 * which reads as a length of 0.
 */
export function readChartLength(name: string): number | undefined {
  if (readChartVariable(name) === "") return undefined;
  const cacheKey = probeCacheKey("length", name);
  const cached = probeCache.get(cacheKey);
  if (cached !== undefined) return parseLength(cached);
  const probe = probeElement();
  probe.style.width = `var(${name})`;
  const computed = getComputedStyle(probe).width.trim();
  probeCache.set(cacheKey, computed);
  return parseLength(computed);
}

/** A unitless number variable (a percentage of a radius), or undefined. */
export function readChartNumber(name: string): number | undefined {
  const raw = readChartVariable(name);
  if (raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}
