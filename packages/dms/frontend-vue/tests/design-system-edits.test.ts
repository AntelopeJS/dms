import { describe, expect, it } from "vitest";
import {
  changedValues,
  type DesignDocument,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import {
  cardRadius,
  documentPatch,
  mergeDiff,
  patchOf,
  RADIUS_PRESETS,
  snapped,
} from "../layers/dms-ui/app/entries/utils/designSystemEdits";
import {
  contrastRatio,
  densityChoice,
  densityPercent,
  fontFamily,
  onFill,
  radiusChoice,
  radiusPx,
} from "../layers/dms-ui/app/entries/utils/designSystemView";

const rem = (value: number) => ({
  $type: "dimension",
  $value: { value, unit: "rem" },
});

function document(base: DesignDocument["tokens"]["base"] = {}): DesignDocument {
  return { theme: {}, tokens: { base, light: {}, dark: {} } };
}

describe("the variables a preview needs over its stylesheet", () => {
  it("sends a variable changed in one scheme in both, with each scheme's value (fails when a light-only set stands for dark)", () => {
    const under = {
      light: { "--a": "1", "--b": "2" },
      dark: { "--a": "1", "--b": "3" },
    };
    const shown = {
      light: { "--a": "9", "--b": "2" },
      dark: { "--a": "1", "--b": "3" },
    };

    expect(changedValues(under, shown)).toEqual({
      light: { "--a": "9" },
      dark: { "--a": "1" },
    });
  });
});

describe("the patch that undoes a write", () => {
  it("names a key the write added as null, and a key it changed with its old value (fails when an undo leaves the change behind)", () => {
    expect(
      mergeDiff({ roles: { primary: "rose" } }, { roles: { primary: "dms" } }),
    ).toEqual({ roles: { primary: "dms" } });
    expect(mergeDiff({ roles: { secondary: "rose" } }, {})).toEqual({
      roles: null,
    });
    expect(mergeDiff({ a: 1 }, { a: 1 })).toBeUndefined();
  });

  it("sends a token whole, since design_update replaces its value whole (fails when an undo patches a token's value key by key)", () => {
    const before = document({ ui: { radius: rem(0.5) } });
    const after = document({ ui: { radius: rem(0) } });

    expect(documentPatch(after, before)).toEqual({
      tokens: { base: { ui: { radius: rem(0.5) } } },
    });
  });

  it("gives the vision back, and removes one the write added (fails when an undo keeps the new vision)", () => {
    expect(documentPatch({ ...document(), vision: "New" }, document())).toEqual(
      { vision: null },
    );
  });
});

describe("the patch of a change", () => {
  it("gives the radius back to the DMS default at the medium value, and sets both radii otherwise (fails when medium pins a value)", () => {
    expect(patchOf({ kind: "radius", px: RADIUS_PRESETS.medium.ui })).toEqual({
      tokens: { base: { ui: { radius: null }, dms: { "radius-card": null } } },
    });
    expect(patchOf({ kind: "radius", px: 8 })).toEqual({
      tokens: {
        base: { ui: { radius: rem(0.5) }, dms: { "radius-card": rem(1.25) } },
      },
    });
    expect(patchOf({ kind: "radius", px: 0 })).toEqual({
      tokens: {
        base: { ui: { radius: rem(0) }, dms: { "radius-card": rem(0) } },
      },
    });
  });

  it("writes a radius between presets as px over 16 in rem, with the card from the line through the presets (fails when the card keeps a preset's value)", () => {
    expect(patchOf({ kind: "radius", px: 4 }).tokens?.base).toEqual({
      ui: { radius: rem(0.25) },
      dms: { "radius-card": rem(10.57 / 16) },
    });
  });

  it("writes the density as 0.25 rem times its percent, and nothing at 100 % (fails when regular pins a spacing)", () => {
    expect(patchOf({ kind: "density", percent: 100 })).toEqual({
      tokens: { base: { spacing: null } },
    });
    expect(patchOf({ kind: "density", percent: 88 })).toEqual({
      tokens: { base: { spacing: rem(0.22) } },
    });
    expect(patchOf({ kind: "density", percent: 120 })).toEqual({
      tokens: { base: { spacing: rem(0.3) } },
    });
    expect(patchOf({ kind: "density", percent: 82 })).toEqual({
      tokens: { base: { spacing: rem(0.205) } },
    });
  });

  it("points the neutral role and the surfaces at a palette, and picking the DMS's neutral gives both back (fails when the surfaces keep the old neutral)", () => {
    const slate = patchOf({ kind: "neutral", palette: "slate" });
    expect(slate.theme).toEqual({ roles: { neutral: "slate" } });
    expect(slate.tokens?.light?.ui).toMatchObject({
      "bg-muted": { $type: "color", $value: "{color.slate.50}" },
    });

    const reset = patchOf({ kind: "neutral", palette: "neutral" });
    expect(reset.theme).toEqual({ roles: { neutral: null } });
    expect(reset.tokens?.dark?.ui).toMatchObject({ bg: null });
  });

  it("removes the whole logo with the light one, and the dark one alone (fails when removing light leaves a dark logo with no light)", () => {
    expect(
      patchOf({ kind: "logo", slot: "default", mode: "light", upload: null }),
    ).toEqual({ theme: { brand: { logo: { default: null } } } });
    expect(
      patchOf({ kind: "logo", slot: "default", mode: "dark", upload: null }),
    ).toEqual({ theme: { brand: { logo: { default: { dark: null } } } } });
  });

  it("removes the logo of the slot it names and leaves the others (fails when every removal clears the full logo)", () => {
    expect(
      patchOf({ kind: "logo", slot: "collapsed", mode: "light", upload: null }),
    ).toEqual({ theme: { brand: { logo: { collapsed: null } } } });
    expect(
      patchOf({ kind: "logo", slot: "email", mode: "light", upload: null }),
    ).toEqual({ theme: { brand: { logo: { email: null } } } });
  });
});

describe("the radius and density a slider snaps to", () => {
  const radii = [0, 3, RADIUS_PRESETS.medium.ui, 8];

  it("lands 5 px on Medium and leaves 4 px alone, since only a distance under one step snaps (fails when every value snaps or none does)", () => {
    expect(snapped(5, radii, 1)).toBe(RADIUS_PRESETS.medium.ui);
    expect(snapped(6, radii, 1)).toBe(RADIUS_PRESETS.medium.ui);
    expect(snapped(4, radii, 1)).toBe(4);
    expect(snapped(3.4, radii, 1)).toBe(3);
  });

  it("takes the nearest preset when two lie within one step (fails when the first one in the list wins)", () => {
    expect(snapped(92, [88, 100], 20)).toBe(88);
    expect(snapped(97, [88, 100], 20)).toBe(100);
    expect(snapped(110, [88, 100, 120], 2)).toBe(110);
  });
});

describe("the card radius that goes with a radius", () => {
  it("passes through every preset's pair (fails when a preset's card is rounded off the line)", () => {
    for (const { ui, card } of Object.values(RADIUS_PRESETS)) {
      expect(cardRadius(ui)).toBeCloseTo(card, 6);
    }
  });

  it("is a straight line between two presets and keeps Large's ratio above it (fails when it stays at 20 px or bends)", () => {
    expect(cardRadius(1.5)).toBeCloseTo(4, 6);
    expect(cardRadius(10)).toBeCloseTo(25, 6);
    expect(cardRadius(12)).toBeCloseTo(30, 6);
  });
});

describe("what the inspector reads of the design", () => {
  it("reads the radius and density choices, and custom for a value no choice gives (fails when a hand-set value shows as a choice)", () => {
    expect(radiusChoice(document())).toBe("medium");
    expect(radiusChoice(document({ ui: { radius: rem(0.1875) } }))).toBe(
      "small",
    );
    expect(radiusChoice(document({ ui: { radius: rem(0.3) } }))).toBe("custom");
    expect(radiusChoice(document({ ui: { radius: rem(0.5) } }))).toBe("large");
    expect(densityChoice(document())).toBe("regular");
    expect(densityChoice(document({ spacing: rem(0.3) }))).toBe("comfortable");
    expect(densityChoice(document({ spacing: rem(0.22) }))).toBe("compact");
    expect(densityChoice(document({ spacing: rem(0.27) }))).toBe("custom");
  });

  it("reads the stored radius and density back as the numbers the sliders show (fails when the default reads as zero)", () => {
    expect(radiusPx(document())).toBeCloseTo(5.33, 2);
    expect(radiusPx(document({ ui: { radius: rem(0.3125) } }))).toBe(5);
    expect(densityPercent(document())).toBe(100);
    expect(densityPercent(document({ spacing: rem(0.205) }))).toBeCloseTo(82);
  });

  it("reads a hand-set 5.33 px as Medium and 5 px as custom (fails when the match is exact to the last digit, or loose by a whole pixel)", () => {
    expect(radiusChoice(document({ ui: { radius: rem(5.33 / 16) } }))).toBe(
      "medium",
    );
    expect(radiusChoice(document({ ui: { radius: rem(5 / 16) } }))).toBe(
      "custom",
    );
  });

  it("measures the contrast of a role's ink on its fill (fails when the ratio is not WCAG's)", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBe(21);
    const values = {
      light: {
        "--ui-color-success-500": "#00bc7d",
        "--ui-on-success": "#002c22",
      },
      dark: {},
    };
    expect(onFill(values, "success", "light")?.ratio).toBeGreaterThan(4.5);
    expect(onFill(values, "neutral", "light")).toBeUndefined();
  });

  it("shows a contrast rounded down, so a pair under AA never reads as passing (fails when 4.4957 rounds to 4.5)", () => {
    expect(contrastRatio("#647d67", "#ffffff")).toBe(4.49);
  });

  it("names the first family of a font stack, unquoted (fails when the name keeps its quotes)", () => {
    const values = {
      light: { "--font-sans": '"IBM Plex Sans", ui-sans-serif' },
      dark: {},
    };
    expect(fontFamily(values, "sans")).toBe("IBM Plex Sans");
  });
});
