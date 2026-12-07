import { describe, expect, it } from "vitest";
import { CHROME_CSS, TOOLBAR_SFC } from "./helpers/canvas-chrome-sources";

const REM_PX = 16;

interface ContainerRule {
  maxWidthPx: number;
  selectors: string;
  declarations: string;
}

/** The `@container dms-canvas (max-width: …)` rules of a stylesheet, in source order. */
function containerRules(css: string): ContainerRule[] {
  const rules: ContainerRule[] = [];
  const pattern =
    /@container dms-canvas \(max-width: ([\d.]+)rem\) \{\s*([^{}\s][^{}]*)\{([^}]*)\}\s*\}/g;
  for (const match of css.matchAll(pattern)) {
    rules.push({
      maxWidthPx: Number(match[1]) * REM_PX,
      selectors: match[2] ?? "",
      declarations: match[3] ?? "",
    });
  }
  return rules;
}

/** What a canvas `width` px wide applies to the elements `selector` names. */
function applied(css: string, width: number, selector: string): string[] {
  return containerRules(css)
    .filter(
      (rule) => width <= rule.maxWidthPx && rule.selectors.includes(selector),
    )
    .map((rule) => rule.declarations.replace(/\s+/g, " ").trim());
}

const WIDTHS = [264, 343, 390, 768, 1024, 1440];

describe("the chrome of a canvas at the widths of its container", () => {
  it("lifts the corner panels above the toolbar under 60rem and by two rows under 30rem, and never on a wide canvas (fails when a corner panel is left where the toolbar reaches)", () => {
    const lifts = Object.fromEntries(
      WIDTHS.map((width) => [
        width,
        applied(CHROME_CSS, width, ".dms-canvas-corner").at(-1),
      ]),
    );

    expect(lifts).toEqual({
      264: "margin-bottom: calc(var(--spacing) * 27);",
      343: "margin-bottom: calc(var(--spacing) * 27);",
      390: "margin-bottom: calc(var(--spacing) * 27);",
      768: "margin-bottom: calc(var(--spacing) * 18);",
      1024: undefined,
      1440: undefined,
    });
  });

  it("hides the minimap under 40rem and keeps it from there up (fails when the minimap stays over the toolbar of a phone)", () => {
    const hidden = Object.fromEntries(
      WIDTHS.map((width) => [
        width,
        applied(CHROME_CSS, width, ".dms-canvas-minimap-chrome").length > 0,
      ]),
    );

    expect(hidden).toEqual({
      264: true,
      343: true,
      390: true,
      768: false,
      1024: false,
      1440: false,
    });
  });

  it("covers the legend and the minimap of a Vue Flow canvas as it does the mockup's (fails when only the mockup's chrome keeps clear)", () => {
    expect(
      applied(CHROME_CSS, 768, ".vue-flow__panel.bottom:not(.center)"),
    ).toHaveLength(1);
    expect(applied(CHROME_CSS, 343, ".vue-flow__minimap")).toHaveLength(1);
  });

  it("drops the zoom level of the toolbar under 30rem so the buttons fit on one row where they can (fails when the level keeps its width on a phone)", () => {
    const levelRules = containerRules(TOOLBAR_SFC).filter((rule) =>
      rule.selectors.includes(".dms-canvas-toolbar__level"),
    );

    expect(levelRules.map((rule) => Math.ceil(rule.maxWidthPx))).toEqual([
      30 * REM_PX,
    ]);
    expect(levelRules[0]?.declarations).toContain("display: none");
  });
});
