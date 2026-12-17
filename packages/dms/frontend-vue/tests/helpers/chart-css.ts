import { vi } from "vitest";

const VARIABLE_NAME = /^var\((--[\w-]+)/;

/**
 * jsdom resolves no `var()` in a computed width or colour: the probe the
 * chart reads a length or a colour through gets the variable it names, read
 * where the probe sits. Variables themselves cascade as in a browser, so a
 * rule decides which element sees which value.
 */
export function stubChartCss(): void {
  const read = window.getComputedStyle.bind(window);
  vi.stubGlobal("getComputedStyle", (element: Element) => {
    const style = read(element);
    if (!(element instanceof HTMLElement)) return style;
    const holder = read(element.parentElement ?? element);
    const resolve = (declared: string): string => {
      const name = VARIABLE_NAME.exec(declared)?.[1];
      return name ? holder.getPropertyValue(name).trim() : declared;
    };
    return {
      width: resolve(element.style.width),
      backgroundColor: resolve(element.style.backgroundColor),
      getPropertyValue: (name: string) => style.getPropertyValue(name),
    };
  });
}

/** Add a stylesheet rule to the document. */
export function addChartRule(css: string): HTMLStyleElement {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  return style;
}

/** The chart atom's variables as the DMS default stylesheet declares them, on the root. */
export function chartVariables(
  declarations: Record<string, string>,
): HTMLStyleElement {
  const body = Object.entries(declarations)
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ");
  return addChartRule(`:root { ${body} }`);
}
