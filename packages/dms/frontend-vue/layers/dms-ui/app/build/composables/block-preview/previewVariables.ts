import { PREVIEW_THEMES, type PreviewTheme } from "../../utils/blockPreview";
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
 * it wins over the compiled design system. Each value goes through `setProperty`, which
 * reads it as one declaration's value and nothing more.
 */
export function applyVariables(variables: PreviewVariables): void {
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
}
