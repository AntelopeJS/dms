// @vitest-environment jsdom
/**
 * A chart on the mockup's Components canvas reads its colours from the design
 * surface rule scoped to the card body, and reads them again when the design
 * changes.
 *
 * @packageDocumentation
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearChartColorCache,
  resolveChartColor,
} from "../layers/dms-ui/app/composables/chart/useChartTheme";

/** jsdom resolves no `var()` in a colour: read the variable where the probe sits. */
function stubProbeResolution(): void {
  const read = window.getComputedStyle.bind(window);
  vi.stubGlobal("getComputedStyle", (probe: Element) => ({
    backgroundColor: read(probe.parentElement ?? probe)
      .getPropertyValue("--ui-primary")
      .trim(),
  }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = "";
  document.body.innerHTML = "";
  clearChartColorCache();
});

function addRule(css: string): HTMLStyleElement {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  return style;
}

describe("chart colours on the design surface", () => {
  it("reads the surface's variable and not the root's (fails when the probe sits in body)", () => {
    stubProbeResolution();
    addRule(":root { --ui-primary: rgb(1,2,3); }");
    addRule(
      "[data-dms-components-world] [data-dms-component-card-body] { --ui-primary: rgb(9,8,7); }",
    );
    document.body.innerHTML =
      "<div data-dms-components-world><div data-dms-component-card-body></div></div>";
    expect(resolveChartColor("primary")).toBe("rgb(9,8,7)");
  });

  it("reads a changed surface variable after the cache is cleared", () => {
    stubProbeResolution();
    const rule = addRule(
      "[data-dms-component-card-body] { --ui-primary: rgb(1,2,3); }",
    );
    document.body.innerHTML = "<div data-dms-component-card-body></div>";
    expect(resolveChartColor("primary")).toBe("rgb(1,2,3)");
    rule.textContent =
      "[data-dms-component-card-body] { --ui-primary: rgb(4,5,6); }";
    clearChartColorCache();
    expect(resolveChartColor("primary")).toBe("rgb(4,5,6)");
  });
});
