import { PREVIEW_THEMES, type PreviewTheme } from "../../utils/blockPreview";
import type {
  DmsBrandingLogo,
  DmsLogoSources,
} from "#dms-core/app/entries/shared/types/app-config";
import type { PreviewVariables } from "../../utils/blockPreviewVariables";

/** The selector each scheme's variables are set under, as the compiled design system sets them, so a dark part of a light page reads the dark values. */
const SCHEME_SELECTORS: Readonly<Record<PreviewTheme, string>> = {
  light: ":root",
  dark: ".dark",
};

/**
 * Marks the style element that holds the variables the preview was handed,
 * and `<html>` once a set is applied: an element that copies the page's
 * variables, such as a sketch, watches that attribute to copy them again.
 */
export const PREVIEW_VARIABLES_ATTRIBUTE = "data-dms-preview-variables";

function variablesSheet(): CSSStyleSheet | null {
  let element = document.head.querySelector<HTMLStyleElement>(
    `style[${PREVIEW_VARIABLES_ATTRIBUTE}]`,
  );
  if (!element) {
    element = document.createElement("style");
    element.setAttribute(PREVIEW_VARIABLES_ATTRIBUTE, "");
    document.head.append(element);
  }
  return element.sheet;
}

/**
 * Sets `variables` on the preview's own document alone, in place of the last
 * set: one rule per scheme, after every stylesheet and outside any layer, so
 * it wins over the compiled design system. Each value goes through
 * `setProperty`, which reads it as one declaration's value and nothing more.
 */
export function applyVariables(
  variables: PreviewVariables,
  page?: { brand?: { logo?: DmsBrandingLogo } },
): void {
  const sheet = variablesSheet();
  if (!sheet) return;
  while (sheet.cssRules.length > 0) sheet.deleteRule(0);
  let count = 0;
  for (const scheme of PREVIEW_THEMES) {
    const values = variables[scheme];
    if (!values) continue;
    const rule =
      sheet.cssRules[
        sheet.insertRule(`${SCHEME_SELECTORS[scheme]}{}`, sheet.cssRules.length)
      ];
    if (!(rule instanceof CSSStyleRule)) continue;
    for (const [name, value] of Object.entries(values)) {
      rule.style.setProperty(name, value);
      count += 1;
    }
  }
  document.documentElement.setAttribute(
    PREVIEW_VARIABLES_ATTRIBUTE,
    String(count),
  );
  applyDraftFaces(variables.assets?.faces);
  applyDraftLogo(page?.brand?.logo, variables.assets?.logo);
}

const FACES_ATTRIBUTE = "data-dms-draft-faces";

/**
 * Loads the `@font-face` rules of a mockup's draft of the design system into
 * `document`, in place of the last ones, or removes them with no URL: the
 * fonts the draft names and `design/` does not then draw.
 */
export function applyDraftFaces(
  href: string | undefined,
  target: Document = document,
): void {
  const current = target.head.querySelector<HTMLLinkElement>(
    `link[${FACES_ATTRIBUTE}]`,
  );
  if (href === undefined) {
    current?.remove();
    return;
  }
  if (current?.getAttribute("href") === href) return;
  const link = target.createElement("link");
  link.rel = "stylesheet";
  link.href = href;
  link.setAttribute(FACES_ATTRIBUTE, "");
  target.head.append(link);
  link.addEventListener("load", () => current?.remove(), { once: true });
}

const ownLogos = new WeakMap<DmsBrandingLogo, DmsLogoSources>();

/**
 * Draws the logo of a mockup's draft in place of the project's in a page
 * preview's sidebar and header, or the project's again with none.
 */
export function applyDraftLogo(
  logo: DmsBrandingLogo | undefined,
  draft: Partial<Record<PreviewTheme, string>> | undefined,
): void {
  if (!logo) return;
  if (!ownLogos.has(logo)) ownLogos.set(logo, { ...logo.default });
  const own = ownLogos.get(logo);
  const light = draft?.light;
  logo.default =
    light === undefined || !own
      ? (own ?? logo.default)
      : { light, dark: draft?.dark ?? light };
}
