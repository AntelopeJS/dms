import { ref, type Ref } from "vue";
import type { PreviewSketch } from "./blockPreview";
import { STUDIO_PATH } from "./mockupLinks";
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
 * markup, and only so: `href` first, holding the mockup's viewer path, then
 * `target="_top"`. The frame's `<base>` is `about:srcdoc`, so the path is
 * drawn as an absolute URL.
 */
const PAGE_LINK = `<a href="(${STUDIO_PATH}/[^"?/]+\\?[^"]*)" target="_top"`;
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
html{color-scheme:var(--sketch-scheme);background:transparent}
body{margin:0;padding:0;background:transparent;font:14px/1.5 var(--font-sans);color:var(--ui-text);-webkit-font-smoothing:antialiased}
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

/** The scheme `<html>` carries now. */
function documentScheme(): SketchScheme {
  return document.documentElement.classList.contains(DARK_THEME_CLASS)
    ? "dark"
    : "light";
}

/** The scheme `<html>` carries, kept in step with its class once something reads it. */
let observedScheme: Ref<SketchScheme> | undefined;

function schemeSource(): Ref<SketchScheme> {
  if (observedScheme) return observedScheme;
  const scheme = ref(documentScheme());
  new MutationObserver(() => {
    scheme.value = documentScheme();
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  observedScheme = scheme;
  return scheme;
}

/**
 * The scheme the dashboard shows now: its dark class on `<html>`, or light.
 * Read in a computed, a watcher or a render function, it is a reactive source:
 * they run again when the dashboard changes its color mode.
 */
export function currentSketchScheme(): SketchScheme {
  return schemeSource().value;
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
