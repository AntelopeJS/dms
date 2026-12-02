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
 * The variables a sketch's frame receives from the dashboard, which a
 * sandboxed document does not inherit: the public variables by name, and
 * each `--sketch-*` alias older sketches use, with the public variable it
 * stands for.
 */
export interface SketchVocabulary {
  readonly variables: readonly string[];
  readonly aliases: Readonly<Record<string, string>>;
}

const UNSAFE_VALUE = /[{};]/;

const SKETCH_BASE_CSS = `*,*::before,*::after{box-sizing:border-box}
html{color-scheme:var(--sketch-scheme);background:var(--ui-bg-muted)}
body{margin:0;padding:16px;font:14px/1.5 var(--font-sans);color:var(--ui-text);-webkit-font-smoothing:antialiased}
h1,h2,h3,h4{margin:0 0 .5em;color:var(--ui-text-highlighted);line-height:1.25}
p{margin:0 0 .5em}
img,svg{max-width:100%}
code,kbd,pre{font-family:var(--font-mono)}
[data-fixture]{text-decoration:underline dotted var(--ui-warning);text-decoration-thickness:1.5px;text-underline-offset:.2em}`;

/** Reads a dashboard variable; an empty string when it is unset. */
export type TokenReader = (variable: string) => string;

function htmlSafeCss(css: string): string {
  return css.replaceAll("<", "\\3c ");
}

function frameValue(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed === "" || UNSAFE_VALUE.test(trimmed)) return undefined;
  return htmlSafeCss(trimmed);
}

/**
 * The `:root` rule giving a sandboxed sketch the dashboard's theme: each
 * public variable of `vocabulary` with the value `read` gives, left out when
 * unset or unsafe, and each alias pointing at its variable.
 */
export function sketchTokensCss(
  scheme: SketchScheme,
  read: TokenReader,
  vocabulary: SketchVocabulary,
): string {
  const declarations = vocabulary.variables.flatMap((name) => {
    const value = frameValue(read(name));
    return value === undefined ? [] : [`${name}:${value};`];
  });
  const aliases = Object.entries(vocabulary.aliases).map(
    ([alias, name]) => `${alias}:var(${name});`,
  );
  return `:root{--sketch-scheme:${scheme};${declarations.join("")}${aliases.join("")}}`;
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

/** The part of Vite's `import.meta.hot` a sketch listens on in development. */
export interface DesignUpdates {
  on(
    event: "dms:design-changed" | "vite:afterUpdate",
    listener: () => void,
  ): void;
}

/**
 * Calls `redraw` each time the dashboard shows a change to the project's
 * `design/`: at the first update Vite applies after `dms:design-changed`,
 * since the stylesheet of that change arrives after the event.
 */
export function onDesignApplied(
  updates: DesignUpdates,
  redraw: () => void,
): void {
  let changed = false;
  updates.on("dms:design-changed", () => {
    changed = true;
  });
  updates.on("vite:afterUpdate", () => {
    if (!changed) return;
    changed = false;
    redraw();
  });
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
