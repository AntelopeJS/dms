import {
  compileDesign,
  type DesignSource,
  dmsDefaultDesign,
  parseDesign,
} from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import {
  type ContrastFinding,
  designHealth,
  type HealthFinding,
} from "../layers/dms-ui/app/entries/utils/designHealth";
import { contrastRatio } from "../layers/dms-ui/app/entries/utils/designSystemView";

const dmsDefault = dmsDefaultDesign();

const colour = (hex: string, alpha = 1) => ({
  colorSpace: "srgb",
  components: [1, 3, 5].map(
    (at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255,
  ),
  alpha,
});

/** A design that gives the menus and popovers the colour `popover`, or the translucency's own when none is given. */
function design(
  translucency: "opaque" | "frosted" | "glass",
  popover?: ReturnType<typeof colour>,
): DesignSource {
  const files = new Map(
    Object.entries({
      "theme.json": {
        resolver: "tokens/design.resolver.json",
        components: { surface: { "*": { translucency } } },
      },
      "tokens/design.resolver.json": {
        version: "2025.10",
        sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
        resolutionOrder: [{ $ref: "#/sets/base" }],
      },
      "tokens/base.tokens.json": {
        dms:
          popover === undefined
            ? {}
            : { surface: { popover: { $type: "color", $value: popover } } },
      },
    }).map(([file, json]) => [file, JSON.stringify(json)]),
  );
  const source = parseDesign((file) => files.get(file));
  if (!source) throw new Error("the design does not parse");
  return source;
}

function contrast(
  translucency: "opaque" | "frosted" | "glass",
  popover?: ReturnType<typeof colour>,
): ContrastFinding[] {
  const compiled = compileDesign(
    [...dmsDefault.sources, design(translucency, popover)],
    dmsDefault,
  );
  return designHealth({
    values: {
      ...compiled.resolved,
      increasedContrast: compiled.increasedContrast,
    },
    canvasValues: compiled.resolved,
    ownInks: new Set(),
    computedInks: undefined,
    issues: [],
    warnings: [],
    designProblem: undefined,
  }).filter(
    (finding: HealthFinding): finding is ContrastFinding =>
      finding.kind === "contrast",
  );
}

describe("the Health panel's contrast on a menu or a popover", () => {
  it.each(["opaque", "frosted", "glass"] as const)(
    "reports nothing for the DMS default's %s popover, which keeps the text at AA over any content (fails when a translucent popover keeps so little of its colour that a text reads below AA over white)",
    (translucency) => {
      expect(contrast(translucency)).toEqual([]);
    },
  );

  it("reports the text that falls between a translucent popover's composites over black and over white at about 1:1, naming the backdrop that matches it, where over the canvas alone it would pass (fails when a popover is measured on the canvas, or on its two composites without the one that matches the text)", () => {
    const findings = contrast("opaque", colour("#808080", 0.5));
    const muted = findings.find(
      (finding) => finding.pair === "muted-text" && finding.scheme === "light",
    );

    expect(muted?.severity).toBe("error");
    expect(muted?.ratio).toBeLessThan(1.1);
    expect(muted && contrastRatio(muted.text, muted.surface)).toBe(
      muted?.ratio,
    );
  });
});
