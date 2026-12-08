import { describe, expect, it } from "vitest";
import {
  changedValues,
  type DesignDocument,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import {
  documentPatch,
  mergeDiff,
  patchOf,
} from "../layers/dms-ui/app/entries/utils/designSystemEdits";
import {
  contrastRatio,
  densityChoice,
  fontFamily,
  onFill,
  radiusChoice,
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
  it("gives the radius back to the DMS default on medium, and sets both radii otherwise (fails when medium pins a value)", () => {
    expect(patchOf({ kind: "radius", choice: "medium" })).toEqual({
      tokens: { base: { ui: { radius: null }, dms: { "radius-card": null } } },
    });
    expect(patchOf({ kind: "radius", choice: "large" })).toEqual({
      tokens: {
        base: { ui: { radius: rem(0.5) }, dms: { "radius-card": rem(1.25) } },
      },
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

describe("what the inspector reads of the design", () => {
  it("reads the radius and density choices, and custom for a value no choice gives (fails when a hand-set value shows as a choice)", () => {
    expect(radiusChoice(document())).toBe("medium");
    expect(radiusChoice(document({ ui: { radius: rem(0.1875) } }))).toBe(
      "small",
    );
    expect(radiusChoice(document({ ui: { radius: rem(0.3) } }))).toBe("custom");
    expect(densityChoice(document({ spacing: rem(0.3) }))).toBe("comfortable");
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
