import { vi } from "vitest";

const VARIABLE_NAME = /^var\((--[\w-]+)/;
const LENGTH = /^(?:-?(?:\d+|\d*\.\d+)(?:px|rem|em)|0)$/;

/**
 * jsdom resolves no `var()` in a computed width or colour: the probe the
 * chart reads a length or a colour through gets the variable it names, read
 * where the probe sits. Variables themselves cascade as in a browser, so a
 * rule decides which element sees which value.
 *
 * A width that holds no length is invalid at computed-value time, as in a
 * browser: `auto` for an element that is not rendered (`display: none`), and
 * the used width of `0px` for an absolutely positioned one that is laid out.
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
    const width = (declared: string): string => {
      const value = resolve(declared);
      if (declared === "" || LENGTH.test(value)) return value;
      return element.style.display === "none" ? "auto" : "0px";
    };
    return {
      width: width(element.style.width),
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
