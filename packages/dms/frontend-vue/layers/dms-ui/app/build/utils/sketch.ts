import type { PreviewSketch } from "./blockPreview";
import { MOCKUP_VIEWER_PATH, mockupLinkOf } from "./mockupLinks";

/**
 * How a sketch is drawn. The frame is the security boundary: a `sandbox`
 * with no scripts, an opaque origin, no forms or popups, and top navigation
 * only for a sketch whose one way out is a link to a page
 * ({@link sketchSandbox}), and a CSP that loads nothing but inline styles and
 * `data:` images and fonts.
 */
export const SKETCH_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:";

/**
 * A link to a page of the mockup as the compiler writes it in a sketch's
 * markup, and only so: `href` first, holding the viewer's path, then
 * `target="_top"`. The frame's `<base>` is `about:srcdoc`, so the path is
 * drawn as an absolute URL.
 */
const PAGE_LINK = `<a href="(${MOCKUP_VIEWER_PATH}\\?[^"]*)" target="_top"`;
const EVERY_PAGE_LINK = new RegExp(PAGE_LINK, "g");

/** A route token of a link's row, `{{params.<name>}}`, which the preview fills. */
const ROUTE_TOKEN = /\{\{params\.(\w+)\}\}/g;

/** What a sketch's page links are drawn against: the dashboard's origin, and the route parameters the page shows. */
export interface SketchLinkContext {
  origin: string;
  params?: Readonly<Record<string, string>>;
}

const TOP_NAVIGATION = "allow-top-navigation-by-user-activation";

const HTML_NAMESPACE = "http://www.w3.org/1999/xhtml";
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const MATHML_NAMESPACE = "http://www.w3.org/1998/Math/MathML";
const XLINK_NAMESPACE = "http://www.w3.org/1999/xlink";

const HYPERLINKS: ReadonlySet<string> = new Set(["a", "area"]);
const NESTED_DOCUMENTS: ReadonlySet<string> = new Set([
  "iframe",
  "frame",
  "object",
  "embed",
  "fencedframe",
  "portal",
]);
const SVG_ANIMATIONS: ReadonlySet<string> = new Set([
  "animate",
  "animatemotion",
  "animatetransform",
  "discard",
  "set",
]);

function* drawnElements(root: ParentNode): Generator<Element> {
  for (const element of root.querySelectorAll("*")) {
    yield element;
    if (element instanceof HTMLTemplateElement) {
      yield* drawnElements(element.content);
    }
  }
}

function staysInFrame(target: string | null): boolean {
  return target === null || target === "" || target.toLowerCase() === "_self";
}

function isPageLink(element: Element, origin: string): boolean {
  const href = element.getAttribute("href");
  return (
    element.namespaceURI === HTML_NAMESPACE &&
    element.localName === "a" &&
    !staysInFrame(element.getAttribute("target")) &&
    href !== null &&
    URL.canParse(href) &&
    mockupLinkOf(href, origin) !== undefined
  );
}

function leadsOutOfSketch(element: Element): boolean {
  const name = element.localName;
  const hrefs = [
    element.getAttribute("href"),
    element.getAttributeNS(XLINK_NAMESPACE, "href"),
  ];
  return (
    NESTED_DOCUMENTS.has(name) ||
    (element.namespaceURI === SVG_NAMESPACE &&
      SVG_ANIMATIONS.has(name.toLowerCase())) ||
    (name === "meta" &&
      /refresh/i.test(element.getAttribute("http-equiv") ?? "")) ||
    !staysInFrame(element.getAttribute("target")) ||
    ((HYPERLINKS.has(name) || element.namespaceURI === MATHML_NAMESPACE) &&
      hrefs.some((href) => href !== null && !href.startsWith("#")))
  );
}

/**
 * The frame's `sandbox` for the document `srcdoc` a sketch is drawn as
 * ({@link buildSketchDocument}), read with the browser's parser as the frame
 * reads it, shadow roots it declares included: empty, except when the
 * sketch's links to pages of the mockup on `origin` are its only way out.
 * Then the frame may navigate the window holding the dashboard when the user
 * clicks. The grant holds for every document the frame shows, so a sketch
 * with any other way out (another link leaving its `#anchors`, a target, a
 * refresh, a frame of its own, an animated link) gets none, its page links
 * included. Never scripts, never the dashboard's origin.
 */
export function sketchSandbox(srcdoc: string, origin: string): string {
  const drawn = new DOMParser().parseFromString(srcdoc, "text/html");
  let pageLinks = 0;
  for (const element of drawnElements(drawn)) {
    if (isPageLink(element, origin)) pageLinks += 1;
    else if (leadsOutOfSketch(element)) return "";
  }
  return pageLinks > 0 ? TOP_NAVIGATION : "";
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

/** The scheme the dashboard shows now: its dark class on `<html>`, or light. */
export function currentSketchScheme(): SketchScheme {
  return document.documentElement.classList.contains(DARK_THEME_CLASS)
    ? "dark"
    : "light";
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
 * pages of the mockup are drawn absolute ({@link resolveSketchLinks}).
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
    `</head><body>${links ? resolveSketchLinks(sketch.html, links) : sketch.html}</body></html>`,
  ].join("");
}
