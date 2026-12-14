// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MountedViewer } from "./helpers/mockup-runtime";
import { openComponents } from "./helpers/components-focus";
import { fakeValues } from "./helpers/mockup-design-values";

let viewer: MountedViewer;

/** The rules of the stylesheets that carry a surface's variables to the Design system canvas. */
function canvasRules(): CSSStyleRule[] {
  return [
    ...document.querySelectorAll("style[data-dms-design-surface-variables]"),
  ].flatMap((element) =>
    element instanceof HTMLStyleElement && element.sheet
      ? [...element.sheet.cssRules].flatMap((rule) =>
          rule instanceof CSSStyleRule &&
          rule.selectorText.includes("[data-dms-components-world]")
            ? [rule]
            : [],
        )
      : [],
  );
}

const inlineVariables = (element: HTMLElement) =>
  [...element.style].filter((name) => name.startsWith("--"));

beforeEach(async () => {
  ({ viewer } = await openComponents());
});

afterEach(() => {
  viewer.unmount();
  vi.unstubAllGlobals();
});

describe("the design variables of the Design system canvas's cards", () => {
  it("come from one rule that every card and composition matches, never from an inline copy on each (fails when a card carries the design inline, which a design preview then rewrites card by card, or a card misses the rule)", () => {
    const bodies = [
      ...viewer.host.querySelectorAll<HTMLElement>(
        "[data-dms-components-world] [data-dms-component-card-body]",
      ),
    ];
    expect(bodies.length).toBeGreaterThan(1);
    expect(bodies.flatMap(inlineVariables)).toEqual([]);

    const [rule, ...others] = canvasRules();
    expect(others).toEqual([]);
    expect(rule?.style.getPropertyValue("--ui-primary")).toBe(
      fakeValues({ theme: {}, tokens: { base: {}, light: {}, dark: {} } })
        .light["--ui-primary"],
    );
    for (const body of bodies)
      expect(body.matches(rule?.selectorText ?? "")).toBe(true);
  });
});
