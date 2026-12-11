import { PREVIEW_THEMES, type PreviewTheme } from "../../utils/blockPreview";
import type {
  DmsBrandingLogo,
  DmsLogoSources,
} from "#dms-core/app/entries/shared/types/app-config";
import type {
  PreviewSystemLogos,
  PreviewVariables,
} from "../../utils/blockPreviewVariables";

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
  applySystemFaces(variables.assets?.faces);
  applySystemLogo(page?.brand?.logo, variables.assets?.logo);
}

const FACES_ATTRIBUTE = "data-dms-system-faces";

/**
 * Loads the `@font-face` rules of a design system into `document`, in place
 * of the last ones, or removes them with no URL: the fonts the system names
 * and the ★ system does not then draw.
 */
export function applySystemFaces(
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

const SIDEBAR_LOGO_SLOTS = ["default", "collapsed"] as const;

interface DrawnLogo {
  /** The project's logo of the slot, which the page draws again once the system's is gone. */
  own: DmsLogoSources;
  /** The system's logo the page draws, until the config changes it or the system's logos stop. */
  drawn: DmsLogoSources | undefined;
}

const drawnLogos = new WeakMap<
  DmsBrandingLogo,
  Partial<Record<(typeof SIDEBAR_LOGO_SLOTS)[number], DrawnLogo>>
>();

const sameSources = (a: DmsLogoSources, b: DmsLogoSources): boolean =>
  a.light === b.light && a.dark === b.dark;

/**
 * Draws the sidebar's logos of a design system, the full one and the
 * folded sidebar's, in place of the project's in a page preview, or the
 * project's again for a slot the system draws none of. The project's logo
 * is the one the page's config holds when no system logo of ours stands, so
 * a logo the config changed meanwhile (a replacement that deleted the old
 * file) is the one given back, never the first one the preview saw.
 */
export function applySystemLogo(
  logo: DmsBrandingLogo | undefined,
  system: PreviewSystemLogos | undefined,
): void {
  if (!logo) return;
  const slots = drawnLogos.get(logo) ?? {};
  drawnLogos.set(logo, slots);
  for (const slot of SIDEBAR_LOGO_SLOTS) {
    const standing = logo[slot];
    const before = slots[slot];
    const isOurs =
      before?.drawn !== undefined && sameSources(standing, before.drawn);
    const own = isOurs ? before.own : { ...standing };
    const files = system?.[slot];
    if (files) {
      logo[slot] = { ...files };
      slots[slot] = { own, drawn: { ...files } };
      continue;
    }
    if (isOurs) logo[slot] = { ...own };
    slots[slot] = { own, drawn: undefined };
  }
}
