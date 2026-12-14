// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  all,
  click,
  ENTITIES,
  openExplorer,
  unmount,
} from "./helpers/mockup-database";
import { fakeDesign } from "./helpers/mockup-design-backend";

afterEach(unmount);

const NODE_BOX = "[data-dms-mockup-database-node]";
const SCHEME = "[data-dms-canvas-scheme]";

/** A design whose dark scheme has a background of its own. */
const DESIGN = fakeDesign({
  theme: {},
  tokens: {
    base: {},
    light: {},
    dark: { ui: { bg: { $type: "color", $value: { hex: "#16191c" } } } },
  },
});

/** The rules of the stylesheet that carries a surface's variables, as selector and declarations. */
function variableRules() {
  return [
    ...document.querySelectorAll("style[data-dms-design-surface-variables]"),
  ].flatMap((element) =>
    element instanceof HTMLStyleElement && element.sheet
      ? [...element.sheet.cssRules].flatMap((rule) =>
          rule instanceof CSSStyleRule ? [rule] : [],
        )
      : [],
  );
}

const inlineVariables = (element: HTMLElement) =>
  [...element.style].filter((name) => name.startsWith("--"));

describe("the design variables of the DB explorer's table nodes", () => {
  it("come from one rule that every node matches, in the canvas scheme, never from an inline copy on each node (fails when a node carries the variables inline, a node misses the rule, or the scheme button leaves the rule's values as they were)", async () => {
    await openExplorer({ entities: ENTITIES }, DESIGN);
    const nodes = all(NODE_BOX);
    expect(nodes.length).toBeGreaterThan(1);
    expect(nodes.flatMap(inlineVariables)).toEqual([]);

    const [rule, ...others] = variableRules();
    expect(others).toEqual([]);
    const light = rule?.style.cssText ?? "";
    expect(light).toContain("--");
    for (const node of nodes)
      expect(node.matches(rule?.selectorText ?? "")).toBe(true);

    await click(SCHEME);
    expect(variableRules()).toHaveLength(1);
    expect(variableRules()[0]?.style.cssText).not.toBe(light);
  });
});
