import { isString } from "../../../../dms-core/app/utils/type-check";
import { isPreviewTheme, type PreviewTheme } from "./blockPreview";
import { isRecord, PREVIEW_CHANNEL } from "./blockPreviewChannel";

/**
 * The value of each CSS custom property the preview sets, by scheme: a
 * design system compiled in the editor, drawn before it is written. Each
 * scheme lists every variable it sets; a scheme left out keeps the
 * stylesheet's values. `assets` and `atoms` carry what variables cannot: the
 * fonts and logos of a design system, and the settings of its atoms.
 */
export type PreviewVariables = Partial<
  Record<PreviewTheme, Readonly<Record<string, string>>>
> & { assets?: PreviewSystemAssets; atoms?: PreviewAtoms };

/**
 * What a design system's atom settings compile to, for a page preview to draw
 * them: the rules, and the default variants.
 */
export type PreviewAtoms = {
  /** The rules of the atom settings, as the design compiler writes them for design surfaces: in the utilities layer, each selecting `[data-dms-design-surface]`. */
  css: string;
  /** By Nuxt UI `ui` key, the `variant` and `color` an instance that names none draws. */
  ui: Readonly<
    Record<string, { defaultVariants?: Readonly<Record<string, string>> }>
  >;
};

/**
 * What a design system holds that variables cannot carry, as the development
 * server serves it: the stylesheet of its fonts' `@font-face` rules, and the
 * logos the sidebar draws, each in both schemes with the fallbacks already
 * applied. A logo is the URL the development server serves it at, or an
 * image's own bytes as a data URL, for a version of the design system being
 * previewed.
 */
export type PreviewSystemAssets = {
  faces?: string;
  logo?: PreviewSystemLogos;
};

/** The sidebar's logos in each scheme: the full one, and the folded sidebar's. */
export type PreviewSystemLogos = {
  default?: Record<PreviewTheme, string>;
  collapsed?: Record<PreviewTheme, string>;
};

const SERVED_URL =
  /^\/(?:[\w-]+\/)*@dms-design\/systems\/[a-z0-9][a-z0-9-]{0,63}\//u;
const FACES_URL = new RegExp(
  `${SERVED_URL.source}faces\\.css(?:\\?v=[\\w-]{1,64})?$`,
  "u",
);
const LOGO_URL = new RegExp(
  `${SERVED_URL.source}brand\\/[A-Za-z0-9][\\w.-]{0,199}$`,
  "u",
);
/** An image a version of the design system holds, drawn from its own bytes while the version is previewed: an `<img>` runs no script of it. */
const LOGO_DATA_URL =
  /^data:image\/(?:png|jpeg|gif|webp|avif|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z\d+/]+={0,2}$/u;

/** Whether a preview frame draws a logo served at `url`: it refuses every asset of a design that holds another one. */
export const isLogoUrl = (url: unknown): url is string =>
  isString(url) && (LOGO_URL.test(url) || LOGO_DATA_URL.test(url));

function isSystemLogoSources(
  value: unknown,
): value is Record<PreviewTheme, string> {
  if (!isRecord(value)) return false;
  const { light, dark, ...rest } = value;
  return Object.keys(rest).length === 0 && isLogoUrl(light) && isLogoUrl(dark);
}

function isSystemLogos(value: unknown): value is PreviewSystemLogos {
  if (!isRecord(value)) return false;
  const { default: full, collapsed, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    (full === undefined || isSystemLogoSources(full)) &&
    (collapsed === undefined || isSystemLogoSources(collapsed))
  );
}

/** Whether `value` is what a system's assets may be: same-origin URLs of the design systems the development server serves, and image data URLs for the logos, nothing else. */
export function isPreviewSystemAssets(
  value: unknown,
): value is PreviewSystemAssets {
  if (!isRecord(value)) return false;
  const { faces, logo, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    (faces === undefined || (isString(faces) && FACES_URL.test(faces))) &&
    (logo === undefined || isSystemLogos(logo))
  );
}

/** The most lines of rules a preview's atoms carry: far above the closed list's, at every scope. */
export const MAX_PREVIEW_ATOM_LINES = 1024;

/** The longest stylesheet the atoms carry. */
export const MAX_PREVIEW_ATOMS_CSS_LENGTH = 262144;

const ATOM_RULES_OPENING = "@layer utilities {\n";
const ATOM_RULES_CLOSING = "\n}\n";

/** What a settings rule selects on a design surface: the atom's markers, a scope's classes, one `:not()` of a marker, and the part inside. */
const ATOM_SELECTOR =
  /^\[data-dms-design-surface\] :is\(\.[\w-]+, \[[\w-]+~="[\w-]+"\]\)(?:\.[\w-]+)*(?::not\(\.[\w-]+\))?(?: \[[\w-]+="[\w-]+"\])?$/u;

/** The properties the settings' rules declare. */
const ATOM_PROPERTIES: ReadonlySet<string> = new Set([
  "border-radius",
  "text-transform",
  "letter-spacing",
  "font-weight",
  "padding-inline",
  "padding-inline-start",
  "padding-inline-end",
  "height",
  "padding-block",
  "font-size",
  "line-height",
]);

const ATOM_RULE = /^ {2}(.+?) \{ (.+); \}$/u;

function isAtomDeclaration(declaration: string): boolean {
  const colon = declaration.indexOf(": ");
  if (colon < 0) return false;
  const value = declaration.slice(colon + 2);
  return (
    ATOM_PROPERTIES.has(declaration.slice(0, colon)) &&
    value.length > 0 &&
    isPreviewVariableValue(value)
  );
}

function isAtomRule(line: string): boolean {
  const rule = ATOM_RULE.exec(line);
  if (!rule) return false;
  const [, selector = "", declarations = ""] = rule;
  return (
    ATOM_SELECTOR.test(selector) &&
    declarations.split("; ").every(isAtomDeclaration)
  );
}

/** Whether `css` is rules the design compiler writes for design surfaces, and nothing else: empty, or the utilities layer holding rules that select a surface and declare what the settings declare. */
export function isPreviewAtomsCss(css: string): boolean {
  if (css === "") return true;
  if (
    css.length > MAX_PREVIEW_ATOMS_CSS_LENGTH ||
    !css.startsWith(ATOM_RULES_OPENING) ||
    !css.endsWith(ATOM_RULES_CLOSING)
  )
    return false;
  const lines = css
    .slice(ATOM_RULES_OPENING.length, -ATOM_RULES_CLOSING.length)
    .split("\n");
  return lines.length <= MAX_PREVIEW_ATOM_LINES && lines.every(isAtomRule);
}

/** The Nuxt UI `ui` keys of the atoms of the closed list a design system tunes. */
export const PREVIEW_ATOM_UI_KEYS: ReadonlySet<string> = new Set([
  "button",
  "badge",
  "input",
  "card",
  "label",
  "sidebar",
  "nav",
]);

const DEFAULT_VARIANT_KEYS: ReadonlySet<string> = new Set(["variant", "color"]);
const DEFAULT_VARIANT_VALUE = /^[a-z][a-z\d-]{0,31}$/u;

function isAtomUi(value: unknown): value is PreviewAtoms["ui"][string] {
  if (!isRecord(value)) return false;
  const { defaultVariants, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    (defaultVariants === undefined ||
      (isRecord(defaultVariants) &&
        Object.entries(defaultVariants).every(
          ([key, variant]) =>
            DEFAULT_VARIANT_KEYS.has(key) &&
            isString(variant) &&
            DEFAULT_VARIANT_VALUE.test(variant),
        )))
  );
}

/** Whether `value` is the atoms a preview draws: rules a design compiler writes for design surfaces, and the default variants of the atoms of the closed list. */
export function isPreviewAtoms(value: unknown): value is PreviewAtoms {
  if (!isRecord(value)) return false;
  const { css, ui, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    isString(css) &&
    isPreviewAtomsCss(css) &&
    isRecord(ui) &&
    Object.entries(ui).every(
      ([key, atom]) => PREVIEW_ATOM_UI_KEYS.has(key) && isAtomUi(atom),
    )
  );
}

/**
 * Parent → iframe: set these variables on the preview's own document, in
 * place of the last set, without drawing the page again. An empty set gives
 * the stylesheet's values back.
 */
export interface PreviewVariablesMessage {
  channel: typeof PREVIEW_CHANNEL;
  type: "variables";
  variables: PreviewVariables;
}

/** The most variables one scheme sets: twice the DMS's compiled set. */
export const MAX_PREVIEW_VARIABLES = 1024;

/** The longest value a variable takes: about six times the DMS's longest, a font stack. */
export const MAX_PREVIEW_VARIABLE_LENGTH = 512;

const VARIABLE_NAME = /^--[\w-]{1,126}$/;

/**
 * What a value may never hold: what ends a declaration or a rule (`;`, `{`,
 * `}`), escapes, markup, comments, `!important`, control characters, and
 * the functions that load a resource.
 */
const UNSAFE_VALUE =
  /[;{}<>\\!\p{Cc}]|\/\*|\*\/|\b(?:url|src|image-set|image)\s*\(/iu;

const CLOSING = new Map([
  ["(", ")"],
  ["[", "]"],
]);

/** Whether every bracket and quote of `value` closes, in order, so the value ends where it seems to. */
function isBalanced(value: string): boolean {
  const open: string[] = [];
  let quote: string | undefined;
  for (const character of value) {
    const closing = CLOSING.get(character);
    if (quote) {
      if (character === quote) quote = undefined;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (closing) {
      open.push(closing);
    } else if (character === ")" || character === "]") {
      if (open.pop() !== character) return false;
    }
  }
  return quote === undefined && open.length === 0;
}

/** Whether `value` is a value the preview sets: short, balanced, and unable to end its declaration or load anything. */
export function isPreviewVariableValue(value: string): boolean {
  return (
    value.length <= MAX_PREVIEW_VARIABLE_LENGTH &&
    !UNSAFE_VALUE.test(value) &&
    isBalanced(value)
  );
}

function isSchemeVariables(
  value: unknown,
): value is Readonly<Record<string, string>> {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);
  return (
    entries.length <= MAX_PREVIEW_VARIABLES &&
    entries.every(
      ([name, variable]) =>
        VARIABLE_NAME.test(name) &&
        isString(variable) &&
        isPreviewVariableValue(variable),
    )
  );
}

/** Whether `value` is a set of variables a `variables` message may carry, every name and value checked. */
export function isPreviewVariables(value: unknown): value is PreviewVariables {
  if (!isRecord(value)) return false;
  const { assets, atoms, ...schemes } = value;
  return (
    (assets === undefined || isPreviewSystemAssets(assets)) &&
    (atoms === undefined || isPreviewAtoms(atoms)) &&
    Object.entries(schemes).every(
      ([scheme, variables]) =>
        isPreviewTheme(scheme) && isSchemeVariables(variables),
    )
  );
}

export function isVariablesMessage(
  value: unknown,
): value is PreviewVariablesMessage {
  return (
    isRecord(value) &&
    value.channel === PREVIEW_CHANNEL &&
    value.type === "variables" &&
    isPreviewVariables(value.variables)
  );
}

export function previewVariablesMessage(
  variables: PreviewVariables,
): PreviewVariablesMessage {
  return { channel: PREVIEW_CHANNEL, type: "variables", variables };
}
