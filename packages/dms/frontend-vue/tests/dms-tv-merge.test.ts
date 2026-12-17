import { describe, expect, it } from "vitest";
import appConfig from "../layers/dms-layout/app/app.config";
import { tv } from "../layers/dms-ui/app/entries/utils/tv";
import { DMS_TW_MERGE_CONFIG } from "../layers/dms-ui/app/entries/utils/twMergeConfig";

const SIDES = ["", "x", "y", "s", "e", "t", "r", "b", "l"] as const;

const withSide = (prefix: string, side: string): string =>
  side === "" ? prefix : `${prefix}-${side}`;

describe("the DMS tv()", () => {
  it.each(SIDES)(
    "keeps a thin or thick border width %s beside the border color, and lets the last width win (fails when the merge files a width as a color and drops it)",
    (side) => {
      const border = withSide("border", side);
      expect(tv({ base: `${border}-thin border-default` })()).toBe(
        `${border}-thin border-default`,
      );
      expect(tv({ base: `${border}-thick border-default` })()).toBe(
        `${border}-thick border-default`,
      );
      expect(tv({ base: `${border}-thin ${border}-thick` })()).toBe(
        `${border}-thick`,
      );
      expect(tv({ base: `${border}-thick ${border}-2` })()).toBe(`${border}-2`);
      expect(tv({ base: "border-default" })({ class: `${border}-thin` })).toBe(
        `border-default ${border}-thin`,
      );
    },
  );

  it.each(["x", "y"] as const)(
    "keeps the thin and thick divide-%s widths beside the divide color, and lets the last width win (fails when the merge files a width as a color)",
    (axis) => {
      expect(tv({ base: `divide-${axis}-thin divide-default` })()).toBe(
        `divide-${axis}-thin divide-default`,
      );
      expect(tv({ base: `divide-${axis}-thin divide-${axis}-thick` })()).toBe(
        `divide-${axis}-thick`,
      );
    },
  );

  it("does not merge a width of one side into another side's (fails when border-b-thin drops border-t-thin)", () => {
    expect(tv({ base: "border-b-thin border-t-thin" })()).toBe(
      "border-b-thin border-t-thin",
    );
  });

  it.each([
    ["rounded", "rounded-md rounded-pill", "rounded-pill"],
    ["rounded", "rounded-pill rounded-md", "rounded-md"],
    ["rounded-t", "rounded-t-md rounded-t-pill", "rounded-t-pill"],
    ["rounded-ss", "rounded-ss-md rounded-ss-pill", "rounded-ss-pill"],
    ["rounded", "rounded-full rounded-pill", "rounded-pill"],
    ["rounded-b", "rounded-pill rounded-b-none", "rounded-pill rounded-b-none"],
  ])(
    "merges %s-pill as a radius (fails when rounded-md stays beside rounded-pill): %s",
    (_group, input, merged) => {
      expect(tv({ base: input })()).toBe(merged);
    },
  );

  it.each([
    ["font-mono font-label", "font-label"],
    ["font-sans font-data", "font-data"],
    ["font-label font-mono", "font-mono"],
    ["font-label font-semibold", "font-label font-semibold"],
    ["font-semibold font-data", "font-semibold font-data"],
  ])(
    "files font-data and font-label with the font families, not the weights: %s (fails when a family stays beside another or a weight replaces a family)",
    (input, merged) => {
      expect(tv({ base: input })()).toBe(merged);
    },
  );

  it("merges a variant or a class prop over the base the same way (fails when only the base is merged)", () => {
    const pill = tv({
      base: "rounded-md border-thin border-default",
      variants: { round: { true: "rounded-pill" } },
    });
    expect(pill({ round: true })).toBe(
      "border-thin border-default rounded-pill",
    );
    expect(pill({ class: "rounded-pill border-b-thick" })).toBe(
      "border-thin border-default rounded-pill border-b-thick",
    );
  });
});

describe("the tailwind-merge config of the DMS", () => {
  it("is the one Nuxt UI reads from the app config (fails when the app config keeps its own copy, so Nuxt UI's atoms merge differently from the DMS's)", () => {
    expect(appConfig.ui.tv.twMergeConfig).toBe(DMS_TW_MERGE_CONFIG);
  });
});
