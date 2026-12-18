import {
  compileDesign,
  dmsDefaultDesign,
  parseDesign,
} from "@antelopejs/dms-design";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  changedValues,
  type DesignDocument,
  type DesignJson,
  type DesignPaletteTokens,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import {
  cardRadius,
  type DesignPatch,
  documentPatch,
  mergeDiff,
  patchOf,
  RADIUS_PRESETS,
  RADIUS_SCALE,
  ROUNDEST_CARD,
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

const STEPS = [
  "50",
  "100",
  "200",
  "300",
  "400",
  "500",
  "600",
  "700",
  "800",
  "900",
  "950",
] as const;

/** A palette as the palette route answers it, every step the same colour. */
function palette(hex: string): DesignPaletteTokens {
  const token = { $type: "color", $value: { colorSpace: "srgb", hex } };
  return {
    anchor: "500",
    hex,
    tokens: Object.fromEntries(STEPS.map((step) => [step, token])),
  };
}

function group(
  tree: DesignJson | undefined,
  key: string,
): Record<string, DesignJson> {
  const found = z.record(z.string(), z.json()).safeParse(tree);
  const inner = found.success
    ? new Map(Object.entries(found.data)).get(key)
    : undefined;
  const parsed = z.record(z.string(), z.json()).safeParse(inner);
  return parsed.success ? parsed.data : {};
}

/** The role seeds a patch writes in `theme.json`. */
function seedsOf(patch: DesignPatch): Record<string, DesignJson> {
  return group(
    group(group(patch.theme, "$extensions"), "com.antelopejs.dms"),
    "seeds",
  );
}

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

/** The card atom's radius wins over `dms.radius-card`, so a radius edit gives it back (fails when a design whose card atom sets a radius keeps drawing cards from it). */
const CLEARED_CARD_RADIUS = {
  components: { card: { "*": { radius: null } } },
};

describe("the patch of a change", () => {
  it("gives the radius back to the DMS default at the medium value, and sets both radii otherwise (fails when medium pins a value)", () => {
    expect(patchOf({ kind: "radius", px: RADIUS_PRESETS.medium.ui })).toEqual({
      theme: CLEARED_CARD_RADIUS,
      tokens: { base: { ui: { radius: null }, dms: { "radius-card": null } } },
    });
    expect(patchOf({ kind: "radius", px: 8 })).toEqual({
      theme: CLEARED_CARD_RADIUS,
      tokens: {
        base: { ui: { radius: rem(0.5) }, dms: { "radius-card": rem(1.25) } },
      },
    });
    expect(patchOf({ kind: "radius", px: 0 })).toEqual({
      theme: CLEARED_CARD_RADIUS,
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

describe("the patch of a colour change", () => {
  it("points the neutral role and the surfaces at a palette, and the DMS tile gives both back (fails when the surfaces keep the old neutral)", () => {
    const slate = patchOf({ kind: "neutral", palette: "slate" });
    expect(slate.theme?.roles).toEqual({ neutral: "slate" });
    expect(slate.tokens?.light?.ui).toMatchObject({
      "bg-muted": { $type: "color", $value: "{color.slate.50}" },
    });

    const dms = patchOf({ kind: "neutral", palette: null });
    expect(dms.theme?.roles).toEqual({ neutral: null });
    expect(dms.tokens?.dark?.ui).toMatchObject({ bg: null });
  });

  it("applies Tailwind's true grey for the neutral tile, through the palette Nuxt UI renames old-neutral (fails when 'neutral' is a reset to the DMS default)", () => {
    const grey = patchOf({ kind: "neutral", palette: "neutral" });

    expect(grey.theme?.roles).toEqual({ neutral: "neutral" });
    expect(grey.tokens?.light?.ui).toMatchObject({
      "bg-muted": { $type: "color", $value: "{color.old-neutral.50}" },
    });
    expect(grey.tokens?.dark?.ui).toMatchObject({
      bg: { $type: "color", $value: "{color.old-neutral.900}" },
    });
  });

  it("makes primary and secondary from a seed and touches no other role, palette or surface (fails when the seed reaches success, info, warning, error or the neutral)", () => {
    const patch = patchOf({
      kind: "seed",
      hex: "#E11D48",
      primary: palette("#e11d48"),
      secondary: palette("#e1771d"),
    });

    expect(patch.theme?.roles).toEqual({
      primary: "seed",
      secondary: "seed-secondary",
    });
    expect(seedsOf(patch)).toEqual({
      primary: { color: "#E11D48", palette: null, shades: null },
      secondary: { color: "#e1771d", palette: null, shades: null },
    });
    expect(Object.keys(patch.tokens ?? {})).toEqual(["base"]);
    expect(Object.keys(group(patch.tokens?.base, "color"))).toEqual([
      "seed",
      "seed-secondary",
    ]);
    expect(
      Object.keys(group(patch.tokens?.base, "color")["seed"] ?? {}),
    ).toHaveLength(11);
  });

  it("makes only primary's own palette from primary's colour, kept as typed (fails when a role's colour reaches another role or rewrites the secondary)", () => {
    const patch = patchOf({
      kind: "role-color",
      role: "primary",
      hex: "#E11D48",
      palette: palette("#e11d48"),
    });

    expect(patch.theme?.roles).toEqual({ primary: "seed" });
    expect(seedsOf(patch)).toEqual({
      primary: { color: "#E11D48", palette: null, shades: null },
    });
    expect(Object.keys(patch.tokens ?? {})).toEqual(["base"]);
    expect(Object.keys(group(patch.tokens?.base, "color"))).toEqual(["seed"]);
  });

  it("names a role's own palette after the seed, never after the role Nuxt UI aliases (fails when secondary's palette is named secondary)", () => {
    const patch = patchOf({
      kind: "role-color",
      role: "secondary",
      hex: "#7c3aed",
      palette: palette("#7c3aed"),
    });

    expect(patch.theme?.roles).toEqual({ secondary: "seed-secondary" });
    expect(Object.keys(group(patch.tokens?.base, "color"))).toEqual([
      "seed-secondary",
    ]);
  });

  it("draws the surfaces from the neutral's own palette when the neutral is made from a colour (fails when the surfaces keep the old neutral)", () => {
    const patch = patchOf({
      kind: "role-color",
      role: "neutral",
      hex: "#64748b",
      palette: palette("#64748b"),
    });

    expect(patch.theme?.roles).toEqual({ neutral: "seed-neutral" });
    expect(patch.tokens?.light?.ui).toMatchObject({
      "bg-muted": { $type: "color", $value: "{color.seed-neutral.50}" },
    });
  });
});

describe("the patch of a shade edited by hand", () => {
  it("copies a named palette into the role's own one before it sets one step, so the roles sharing it keep it (fails when a shade edits the named palette)", () => {
    const value = { colorSpace: "srgb", components: [1, 0, 0], hex: "#ff0000" };
    const patch = patchOf({
      kind: "shade",
      role: "info",
      step: "300",
      value,
      seed: { palette: "sky", shades: { 300: "#ff0000" } },
      from: "sky",
    });

    expect(patch.theme?.roles).toEqual({ info: "seed-info" });
    const own = group(group(patch.tokens?.base, "color"), "seed-info");
    expect(Object.keys(own)).toHaveLength(11);
    expect(own["200"]).toEqual({ $type: "color", $value: "{color.sky.200}" });
    expect(own["300"]).toEqual({ $type: "color", $value: value });
    expect(Object.keys(group(patch.tokens?.base, "color"))).toEqual([
      "seed-info",
    ]);
    expect(seedsOf(patch)).toEqual({
      info: { color: null, palette: "sky", shades: { 300: "#ff0000" } },
    });
  });

  it("sets one step of a role already on its own palette and keeps the colour it was made from (fails when a shade edit rewrites the other steps or forgets the colour)", () => {
    const value = { colorSpace: "srgb", components: [1, 0, 0], hex: "#ff0000" };
    const patch = patchOf({
      kind: "shade",
      role: "primary",
      step: "700",
      value,
      seed: { color: "#E11D48", shades: { 700: "#ff0000" } },
    });

    expect(patch.theme?.roles).toBeUndefined();
    expect(group(group(patch.tokens?.base, "color"), "seed")).toEqual({
      700: { $type: "color", $value: value },
    });
    expect(seedsOf(patch)).toEqual({
      primary: { color: "#E11D48", palette: null, shades: { 700: "#ff0000" } },
    });
  });

  it("forgets a role's typed colour when a named palette replaces it (fails when the field would show a colour the role no longer has)", () => {
    expect(
      seedsOf(patchOf({ kind: "role", role: "info", palette: "sky" })),
    ).toEqual({ info: null });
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

  it("is a straight line between two presets (fails when it bends)", () => {
    expect(cardRadius(1.5)).toBeCloseTo(4, 6);
  });

  it("runs straight from Large's card to the roundest card at the slider's end, growing with every pixel, and holds it above (fails when the card keeps Large's ratio to 80 px, whose corner cuts into a card's heading)", () => {
    const { large } = RADIUS_PRESETS;
    expect(cardRadius(RADIUS_SCALE.max)).toBe(ROUNDEST_CARD);
    expect(cardRadius(20)).toBeCloseTo(
      large.card + (ROUNDEST_CARD - large.card) / 2,
      6,
    );
    expect(cardRadius(RADIUS_SCALE.max + 8)).toBe(ROUNDEST_CARD);
    for (let px = large.ui + 1; px <= RADIUS_SCALE.max; px += 1) {
      expect(cardRadius(px)).toBeGreaterThan(cardRadius(px - 1));
    }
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

describe("the patch of a sidebar or nav choice", () => {
  const themeOf = (patch: DesignPatch): string =>
    JSON.stringify(patch.theme ?? {});
  const compiledWith = (theme: string) => {
    const source = parseDesign((file) =>
      file === "theme.json" ? theme : undefined,
    );
    if (!source) throw new Error("the theme does not parse");
    const dms = dmsDefaultDesign();
    return compileDesign([...dms.sources, source], dms).resolved.light;
  };

  it("writes the choice under the atom's wide scope, and the design system compiles it to the variables it names (fails when the key lands under a role scope or the compiler never sees it)", () => {
    const solid = patchOf({
      kind: "atom",
      atom: "nav",
      scope: "*",
      key: "active",
      value: "solid",
    });
    const floating = patchOf({
      kind: "atom",
      atom: "sidebar",
      scope: "*",
      key: "layout",
      value: "floating",
    });

    expect(solid.theme).toEqual({
      components: { nav: { "*": { active: "solid" } } },
    });
    expect(floating.theme).toEqual({
      components: { sidebar: { "*": { layout: "floating" } } },
    });
    expect(compiledWith(themeOf(solid))["--dms-nav-active-text"]).not.toBe(
      compiledWith("{}")["--dms-nav-active-text"],
    );
    expect(compiledWith(themeOf(floating))["--dms-sidebar-frame"]).not.toBe(
      compiledWith("{}")["--dms-sidebar-frame"],
    );
  });

  it("is refused by the design system's schema for a value the atom does not list (fails when the editor can write a style the compiler refuses)", () => {
    const ghost = patchOf({
      kind: "atom",
      atom: "nav",
      scope: "*",
      key: "active",
      value: "ghost",
    });

    expect(() => compiledWith(themeOf(ghost))).toThrow();
  });

  it.each([
    ["barRadius", "full", "--dms-chart-bar-radius"],
    ["legendMarker", "circle", "--dms-chart-marker-radius"],
    ["grid", "dashed", "--dms-chart-grid-style"],
    ["seriesFill", "hatched", "--dms-chart-series-fill"],
    ["donutThickness", "thin", "--dms-chart-donut-thickness"],
    ["lineWidth", "thick", "--dms-chart-line-width"],
    ["labelFont", "data", "--dms-chart-font"],
  ] as const)(
    "writes the chart's %s under the atom's wide scope, and the design system compiles it to %s (fails when the key lands under a role scope or the compiler never sees it)",
    (key, value, variable) => {
      const patch = patchOf({
        kind: "atom",
        atom: "chart",
        scope: "*",
        key,
        value,
      });

      expect(patch.theme).toEqual({
        components: { chart: { "*": { [key]: value } } },
      });
      expect(compiledWith(themeOf(patch))[variable]).not.toBe(
        compiledWith("{}")[variable],
      );
    },
  );

  it("is refused by the design system's schema for a chart value the atom does not list (fails when the editor can write a chart style the compiler refuses)", () => {
    const ghost = patchOf({
      kind: "atom",
      atom: "chart",
      scope: "*",
      key: "grid",
      value: "dotted",
    });

    expect(() => compiledWith(themeOf(ghost))).toThrow();
  });
});
