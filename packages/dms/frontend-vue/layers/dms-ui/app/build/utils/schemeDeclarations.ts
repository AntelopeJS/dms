import type { DesignValues } from "./designSystem";

const LIGHT_SELECTORS = new Set([":root", ":host", ".light"]);
const DARK_SELECTOR = ".dark";

function schemeOf(selector: string): keyof DesignValues | undefined {
  const parts = selector.split(",").map((part) => part.trim());
  if (parts.every((part) => LIGHT_SELECTORS.has(part))) return "light";
  return parts.length === 1 && parts[0] === DARK_SELECTOR ? "dark" : undefined;
}

function visit(rules: CSSRuleList, found: DesignValues): void {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      const scheme = schemeOf(rule.selectorText);
      if (!scheme) continue;
      for (const name of rule.style) {
        const value = rule.style.getPropertyValue(name).trim();
        if (name.startsWith("--") && value.includes("var(")) {
          found[scheme][name] = value;
        }
      }
    } else if (rule instanceof CSSGroupingRule) {
      visit(rule.cssRules, found);
    }
  }
}

/**
 * The custom properties the page's stylesheets declare for light (`:root`, `:host`, `.light`) and on
 * `.dark` from other variables, such as Nuxt UI's `--ui-secondary:
 * var(--ui-color-secondary-500)`, as written. A variable declared so is
 * computed where it is declared, on the root, so an element that sets the
 * variables it reads must declare it again to read its own: the specimen
 * board does, to draw a scheme other than the editor's.
 */
export function schemeDeclarations(sheets: StyleSheetList): DesignValues {
  const found: DesignValues = { light: {}, dark: {} };
  for (const sheet of sheets) {
    try {
      visit(sheet.cssRules, found);
    } catch {
      continue;
    }
  }
  return found;
}

/** Every variable an element must carry to draw `values` in each scheme on its own: the declarations under them, the scheme's values over. */
export function selfContained(
  declarations: DesignValues,
  values: DesignValues,
): DesignValues {
  return {
    light: { ...declarations.light, ...values.light },
    dark: { ...declarations.light, ...declarations.dark, ...values.dark },
  };
}
