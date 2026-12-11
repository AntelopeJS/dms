import { isString } from "../../../../dms-core/app/utils/type-check";
import { isPreviewTheme, type PreviewTheme } from "./blockPreview";
import { isRecord, PREVIEW_CHANNEL } from "./blockPreviewChannel";

/**
 * The value of each CSS custom property the preview sets, by scheme: a
 * design system compiled in the editor, drawn before it is written. Each
 * scheme lists every variable it sets; a scheme left out keeps the
 * stylesheet's values.
 */
export type PreviewVariables = Partial<
  Record<PreviewTheme, Readonly<Record<string, string>>>
> & { assets?: PreviewDraftAssets };

/**
 * What a mockup's draft of the design system holds that variables cannot
 * carry, as the development server serves it: the stylesheet of its fonts'
 * `@font-face` rules, and the logos the sidebar draws, each in both schemes
 * with the fallbacks already applied. A logo is the URL the development
 * server serves it at, or an image's own bytes as a data URL, for a version
 * of the design system being previewed.
 */
export type PreviewDraftAssets = {
  faces?: string;
  logo?: PreviewDraftLogos;
};

/** The sidebar's logos in each scheme: the full one, and the folded sidebar's. */
export type PreviewDraftLogos = {
  default?: Record<PreviewTheme, string>;
  collapsed?: Record<PreviewTheme, string>;
};

const SERVED_URL =
  /^\/(?:[\w-]+\/)*@dms-design\/(?:drafts|systems)\/[a-z0-9][a-z0-9-]{0,63}\//u;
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

const isLogoUrl = (url: unknown): url is string =>
  isString(url) && (LOGO_URL.test(url) || LOGO_DATA_URL.test(url));

function isDraftLogoSources(
  value: unknown,
): value is Record<PreviewTheme, string> {
  if (!isRecord(value)) return false;
  const { light, dark, ...rest } = value;
  return Object.keys(rest).length === 0 && isLogoUrl(light) && isLogoUrl(dark);
}

function isDraftLogos(value: unknown): value is PreviewDraftLogos {
  if (!isRecord(value)) return false;
  const { default: full, collapsed, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    (full === undefined || isDraftLogoSources(full)) &&
    (collapsed === undefined || isDraftLogoSources(collapsed))
  );
}

/** Whether `value` is what a draft's or a system's assets may be: same-origin URLs of the drafts and the design systems the development server serves, and image data URLs for the logos, nothing else. */
export function isPreviewDraftAssets(
  value: unknown,
): value is PreviewDraftAssets {
  if (!isRecord(value)) return false;
  const { faces, logo, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    (faces === undefined || (isString(faces) && FACES_URL.test(faces))) &&
    (logo === undefined || isDraftLogos(logo))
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
  const { assets, ...schemes } = value;
  return (
    (assets === undefined || isPreviewDraftAssets(assets)) &&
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
