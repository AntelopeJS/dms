// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  schemeDeclarations,
  selfContained,
} from "../layers/dms-ui/app/entries/utils/schemeDeclarations";

function stylesheet(css: string): void {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
}

afterEach(() => {
  document.head.replaceChildren();
});

describe("the declarations a board carries to draw its own scheme", () => {
  it("reads the variables :root, :host or .light and .dark declare from other variables, and nothing else (fails when Nuxt UI's `:root, :host, .light` rule is skipped)", () => {
    stylesheet(`
      :root, :host, .light { --ui-secondary: var(--ui-color-secondary-500); --ui-bg: #fff; }
      .dark { --ui-secondary: var(--ui-color-secondary-400); }
      .card { --ui-secondary: var(--other); }
    `);

    expect(schemeDeclarations(document.styleSheets)).toEqual({
      light: { "--ui-secondary": "var(--ui-color-secondary-500)" },
      dark: { "--ui-secondary": "var(--ui-color-secondary-400)" },
    });
  });

  it("lays the values over the declarations, and the light declarations under the dark ones (fails when a dark board inherits a variable only :root declares)", () => {
    const declarations = {
      light: { "--a": "var(--x)", "--b": "var(--y)" },
      dark: { "--a": "var(--z)" },
    };
    const values = { light: { "--b": "#111111" }, dark: { "--c": "#222222" } };

    expect(selfContained(declarations, values)).toEqual({
      light: { "--a": "var(--x)", "--b": "#111111" },
      dark: { "--a": "var(--z)", "--b": "var(--y)", "--c": "#222222" },
    });
  });
});
