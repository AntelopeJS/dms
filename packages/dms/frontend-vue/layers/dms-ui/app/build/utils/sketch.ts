import { ref } from "vue";
import type { PreviewSketch } from "./blockPreview";
import { MOCKUP_VIEWER_PATH } from "./mockupLinks";
import { isString } from "../../../../dms-core/app/utils/type-check";
import { isRecord } from "./recordGuards";

/** The type of the message {@link SKETCH_LINK_RELAY} posts. */
const SKETCH_LINK_MESSAGE = "dms-sketch-link";

/**
 * The one script a sketch frame runs, and only a sketch linking to a page of
 * the mockup: a click on such a link posts its URL to the page holding the
 * frame, which opens that page of the mockup ({@link sketchLinkHref}), in
 * place of loading the whole dashboard again.
 */
export const SKETCH_LINK_RELAY = `document.addEventListener("click",function(e){var a=e.target instanceof Element&&e.target.closest("a[target=_top]");if(!a)return;e.preventDefault();parent.postMessage({type:"${SKETCH_LINK_MESSAGE}",href:a.href},"*")})`;

/** The CSP source of {@link SKETCH_LINK_RELAY}: its SHA-256, base64. */
export const SKETCH_LINK_RELAY_SOURCE =
  "'sha256-6lqeH4ElBGXp0HTSjcu3IIz4LMoCGtwgjt4UkUBhX2I='";

/**
 * How a sketch is drawn. The frame is the security boundary: a `sandbox`
 * with an opaque origin, no forms, popups or top navigation, and scripts
 * only for a sketch linking to a page ({@link sketchSandbox}), and a CSP that
 * runs no script but {@link SKETCH_LINK_RELAY} and loads nothing but inline
 * styles and `data:` images and fonts.
 */
export const SKETCH_CSP = `default-src 'none'; script-src ${SKETCH_LINK_RELAY_SOURCE}; style-src 'unsafe-inline'; img-src data:; font-src data:`;

/**
 * A link to a page of the mockup as the compiler writes it in a sketch's
 * markup, and only so: `href` first, holding the viewer's path, then
 * `target="_top"`. The frame's `<base>` is `about:srcdoc`, so the path is
 * drawn as an absolute URL.
 */
const PAGE_LINK = `<a href="(${MOCKUP_VIEWER_PATH}\\?[^"]*)" target="_top"`;
const HOLDS_PAGE_LINK = new RegExp(PAGE_LINK);
const EVERY_PAGE_LINK = new RegExp(PAGE_LINK, "g");

/** A route token of a link's row, `{{params.<name>}}`, which the preview fills. */
const ROUTE_TOKEN = /\{\{params\.(\w+)\}\}/g;

/** What a sketch's page links are drawn against: the dashboard's origin, and the route parameters the page shows. */
export interface SketchLinkContext {
  origin: string;
  params?: Readonly<Record<string, string>>;
}

/**
 * The frame's `sandbox`: empty, except for a sketch linking to a page of the
 * mockup, which runs the scripts its CSP admits, {@link SKETCH_LINK_RELAY}
 * alone. Never top navigation, never the dashboard's origin.
 */
export function sketchSandbox(html: string): string {
  return HOLDS_PAGE_LINK.test(html) ? "allow-scripts" : "";
}

/** The URL of the link a message of {@link SKETCH_LINK_RELAY} says was clicked. */
export function sketchLinkHref(
  data: Parameters<typeof isRecord>[0],
): string | undefined {
  return isRecord(data) &&
    data.type === SKETCH_LINK_MESSAGE &&
    isString(data.href)
    ? data.href
    : undefined;
}

/**
 * `html` with each link to a page of the mockup drawn absolute, against
 * `links.origin`, its route tokens filled from `links.params`, URL-encoded.
 * A token with no parameter is left empty, and the page shows its sample row.
 */
export function resolveSketchLinks(
  html: string,
  links: SketchLinkContext,
): string {
  return html.replace(EVERY_PAGE_LINK, (_link, path: string) => {
    const filled = path.replace(ROUTE_TOKEN, (_token, name: string) =>
      encodeURIComponent(
        (links.params && Object.hasOwn(links.params, name)
          ? links.params[name]
          : undefined) ?? "",
      ),
    );
    return `<a href="${links.origin}${filled}" target="_top"`;
  });
}

export type SketchScheme = "light" | "dark";

/** Class the dashboard puts on `<html>` in its dark theme. */
export const DARK_THEME_CLASS = "dark";

/**
 * A `--sketch-*` token a sketch's CSS may use: read from the dashboard's own
 * variable `source` (a sandboxed document inherits none of them), with the
 * dashboard's default value when that variable is unset.
 */
interface SketchToken {
  name: string;
  source: string;
  light: string;
  dark: string;
}

const SANS_STACK =
  '"Geist", "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif';
const MONO_STACK = '"Geist Mono", ui-monospace, "SF Mono", Menlo, monospace';

export const SKETCH_TOKENS: readonly SketchToken[] = [
  {
    name: "canvas",
    source: "--ui-bg-muted",
    light: "#f4f6f7",
    dark: "#07090b",
  },
  {
    name: "surface",
    source: "--dms-surface-card",
    light: "#ffffff",
    dark: "#10151a",
  },
  {
    name: "surface-muted",
    source: "--dms-bg-muted",
    light: "#f7f9fa",
    dark: "#0d1114",
  },
  { name: "border", source: "--ui-border", light: "#e2e7ea", dark: "#262e36" },
  { name: "text", source: "--ui-text", light: "#2a333b", dark: "#c7d0d8" },
  {
    name: "text-strong",
    source: "--ui-text-highlighted",
    light: "#0b1114",
    dark: "#eef3f6",
  },
  {
    name: "text-muted",
    source: "--ui-text-muted",
    light: "#49525b",
    dark: "#9ea7b0",
  },
  { name: "accent", source: "--ui-primary", light: "#167f8a", dark: "#4dd9e6" },
  {
    name: "accent-fill",
    source: "--dms-accent-fill",
    light: "#4dd9e6",
    dark: "#4dd9e6",
  },
  {
    name: "success",
    source: "--ui-success",
    light: "#15803d",
    dark: "#4ade80",
  },
  { name: "error", source: "--ui-error", light: "#b91c1c", dark: "#f87171" },
  {
    name: "radius",
    source: "--dms-radius-card",
    light: "0.875rem",
    dark: "0.875rem",
  },
  { name: "font", source: "--font-sans", light: SANS_STACK, dark: SANS_STACK },
  {
    name: "font-mono",
    source: "--font-mono",
    light: MONO_STACK,
    dark: MONO_STACK,
  },
];

/** A dashboard value that could end the style element it is written into. */
const UNSAFE_TOKEN_VALUE = /[<>{};]/;

/** Neutral base under the sketch's CSS, so a bare sketch already looks native. */
const SKETCH_BASE_CSS = `*,*::before,*::after{box-sizing:border-box}
html{color-scheme:var(--sketch-scheme);background:var(--sketch-canvas)}
body{margin:0;padding:16px;font:14px/1.5 var(--sketch-font);color:var(--sketch-text);-webkit-font-smoothing:antialiased}
h1,h2,h3,h4{margin:0 0 .5em;color:var(--sketch-text-strong);line-height:1.25}
p{margin:0 0 .5em}
img,svg{max-width:100%}
code,kbd,pre{font-family:var(--sketch-font-mono)}`;

/** Reads a dashboard variable; unset or unsafe values give the token's default. */
export type TokenReader = (variable: string) => string;

function tokenValue(
  token: SketchToken,
  scheme: SketchScheme,
  read: TokenReader,
): string {
  const value = read(token.source).trim();
  if (value === "" || UNSAFE_TOKEN_VALUE.test(value)) return token[scheme];
  return value;
}

/** The `:root` rule giving a sandboxed sketch the dashboard's theme. */
export function sketchTokensCss(
  scheme: SketchScheme,
  read: TokenReader,
): string {
  const declarations = SKETCH_TOKENS.map(
    (token) => `--sketch-${token.name}:${tokenValue(token, scheme, read)};`,
  );
  return `:root{--sketch-scheme:${scheme};${declarations.join("")}}`;
}

export function computedStyleReader(element: Element): TokenReader {
  const style = getComputedStyle(element);
  return (variable) => style.getPropertyValue(variable);
}

/**
 * The scheme `<html>` carries now. `changes` is how many times its class
 * changed, which a reader passes so that it depends on it.
 */
function schemeAfter(changes: number): SketchScheme {
  return changes >= 0 &&
    document.documentElement.classList.contains(DARK_THEME_CLASS)
    ? "dark"
    : "light";
}

/** Counts the changes of the class `<html>` carries, once something reads the scheme: what makes {@link currentSketchScheme} a reactive source. */
const schemeChanges = ref(0);
let isObservingScheme = false;

function observeScheme(): void {
  if (isObservingScheme) return;
  isObservingScheme = true;
  new MutationObserver(() => {
    schemeChanges.value += 1;
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
}

/**
 * The scheme the dashboard shows now: its dark class on `<html>`, or light.
 * Read in a computed, a watcher or a render function, it is a reactive source:
 * they run again when the dashboard changes its color mode.
 */
export function currentSketchScheme(): SketchScheme {
  observeScheme();
  return schemeAfter(schemeChanges.value);
}

/**
 * The standalone document a sketch is drawn in. The CSP comes first in the
 * head, before anything the sketch wrote, so no later markup can loosen it.
 *
 * It draws `sketch.html` and `sketch.css` as given, checking neither: hand it
 * only the sketch `checkSketch` from `@antelopejs/dms/sketch` answered, as a
 * compiled mockup holds it. The frame's CSP stops loads but not a link out,
 * so unchecked markup can navigate the frame away. Its `<base>` makes an
 * `#anchor` resolve inside the frame's own `about:srcdoc` document, where a
 * srcdoc document would otherwise resolve it against the dashboard's URL and
 * load the dashboard into the frame. With `links`, the sketch's links to the
 * pages of the mockup are drawn absolute ({@link resolveSketchLinks}). A
 * sketch holding such a link carries {@link SKETCH_LINK_RELAY}.
 */
export function buildSketchDocument(
  sketch: PreviewSketch,
  tokensCss: string,
  links?: SketchLinkContext,
): string {
  return [
    "<!doctype html><html><head>",
    `<meta http-equiv="Content-Security-Policy" content="${SKETCH_CSP}">`,
    '<base href="about:srcdoc">',
    '<meta charset="utf-8">',
    `<style>${tokensCss}\n${SKETCH_BASE_CSS}</style>`,
    `<style>${sketch.css ?? ""}</style>`,
    HOLDS_PAGE_LINK.test(sketch.html)
      ? `<script>${SKETCH_LINK_RELAY}</script>`
      : "",
    `</head><body>${links ? resolveSketchLinks(sketch.html, links) : sketch.html}</body></html>`,
  ].join("");
}
