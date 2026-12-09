import { describe, expect, it } from "vitest";
import {
  draftSettings,
  settingOf,
} from "../layers/dms-ui/app/entries/utils/designDraftSettings";
import {
  settingName,
  settingText,
} from "../layers/dms-ui/app/entries/utils/designDraftSettingText";
import {
  type DesignDocument,
  type DesignJson,
  PALETTE_STEPS,
} from "../layers/dms-ui/app/entries/utils/designSystem";
import {
  type DesignChange,
  type DesignPatch,
  patchOf,
} from "../layers/dms-ui/app/entries/utils/designSystemEdits";

function isGroup(value: DesignJson): value is { [key: string]: DesignJson } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The pointers a merge patch writes, as the engine names a draft's changes: a token whole, a theme value, the vision. */
function pointersOf(patch: DesignPatch): string[] {
  const pointers: string[] = [];
  const walk = (pointer: string, value: DesignJson, tokens: boolean) => {
    if (!isGroup(value) || (tokens && "$value" in value)) {
      pointers.push(pointer);
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      walk(
        `${pointer}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`,
        child,
        tokens && !key.startsWith("$"),
      );
    }
  };
  if (patch.theme) walk("/theme", patch.theme, false);
  for (const [file, tree] of Object.entries(patch.tokens ?? {})) {
    if (tree) walk(`/tokens/${file}`, tree, true);
  }
  if (patch.vision !== undefined) pointers.push("/vision");
  return pointers;
}

const changed = (...changes: DesignChange[]) =>
  changes.flatMap((change) => pointersOf(patchOf(change)));

const document = (roles: Record<string, string>): DesignDocument => ({
  theme: { roles },
  tokens: { base: {}, light: {}, dark: {} },
});

const ids = (changes: readonly string[], draft?: DesignDocument) =>
  draftSettings(changes, draft).map(({ id, pointers }) => [
    id,
    pointers.length,
  ]);

const SEED_PALETTE = {
  anchor: "500" as const,
  hex: "#0a7fc0",
  tokens: Object.fromEntries(
    PALETTE_STEPS.map((step) => [
      step,
      {
        $type: "color",
        $value: { colorSpace: "srgb", components: [0.1, 0.2, 0.3] },
      },
    ]),
  ),
};

describe("the settings a mockup's draft changes: palettes, fonts and choices", () => {
  it("counts the Neutral palette as one setting, whatever the 37 values it rewrites (fails when the chip counts values)", () => {
    const pointers = changed({ kind: "neutral", palette: "olive" });

    expect(pointers).toHaveLength(38);
    expect(ids(pointers, document({ neutral: "olive" }))).toEqual([
      ["neutral", 38],
    ]);
  });

  it("counts a seed colour as the seed and the secondary: each role, its seed and its 11 steps (fails when the secondary it derives counts as Advanced)", () => {
    const pointers = changed({
      kind: "seed",
      hex: "#0a7fc0",
      primary: SEED_PALETTE,
      secondary: { ...SEED_PALETTE, hex: "#0ac07f" },
    });
    const draft = document({ primary: "seed", secondary: "seed-secondary" });

    expect(pointers).toHaveLength(30);
    expect(ids(pointers, draft)).toEqual([
      ["seed", 15],
      ["role:secondary", 15],
    ]);
  });

  it("tells a primary role picked by name from one a seed colour set", () => {
    const pointers = changed({
      kind: "role",
      role: "primary",
      palette: "violet",
    });

    expect(ids(pointers, document({ primary: "violet" }))).toEqual([
      ["role:primary", 2],
    ]);
    expect(settingOf("/theme/roles/secondary", undefined)).toEqual({
      kind: "role",
      role: "secondary",
    });
  });

  it("names each font slot, the density and the corner radius as a setting of its own", () => {
    const pointers = changed(
      { kind: "font", slot: "sans", stack: ["Inter", "sans-serif"] },
      { kind: "font", slot: "heading", stack: ["Fraunces", "serif"] },
      { kind: "font", slot: "mono", stack: null },
      { kind: "density", percent: 88 },
      { kind: "radius", px: 8 },
    );

    expect(ids(pointers)).toEqual([
      ["font:sans", 1],
      ["font:heading", 1],
      ["font:mono", 1],
      ["radius", 2],
      ["density", 1],
    ]);
  });
});

describe("the settings a mockup's draft changes: logos, atoms, what no control writes", () => {
  it("names the light and the dark logo apart, and each atom and its variant tuned", () => {
    const pointers = [
      "/theme/brand/logo/default/light",
      "/theme/brand/logo/default/dark",
      ...changed(
        {
          kind: "atom",
          atom: "button",
          scope: "primary-solid",
          key: "radius",
          value: "full",
        },
        {
          kind: "atom",
          atom: "button",
          scope: "primary-solid",
          key: "padX",
          value: "4",
        },
        {
          kind: "atom",
          atom: "button",
          scope: "*",
          key: "radius",
          value: "md",
        },
      ),
    ];

    expect(ids(pointers)).toEqual([
      ["logo:default:light", 1],
      ["logo:default:dark", 1],
      ["atom:button:primary-solid", 2],
      ["atom:button:*", 1],
    ]);
  });

  it("counts a pad gesture's one write of several settings of an atom and its variant, an atoms change, as one setting (fails when each setting it carries counts)", () => {
    const pointers = changed({
      kind: "atoms",
      changes: [
        { kind: "atom", atom: "button", scope: "*", key: "padX", value: "4" },
        { kind: "atom", atom: "button", scope: "*", key: "padY", value: "2" },
      ],
    });

    expect(pointers).toHaveLength(2);
    expect(ids(pointers)).toEqual([["atom:button:*", 2]]);
  });

  it("gathers every value no control writes in one Advanced setting, last (fails when an unknown value is dropped or splits the count)", () => {
    const pointers = [
      "/tokens/light/ui/primary",
      "/vision",
      "/tokens/base/color/brand/500",
      "/theme/$extensions/foo",
    ];

    expect(ids(pointers)).toEqual([
      ["vision", 1],
      ["advanced", 3],
    ]);
  });

  it("counts the font group's own $type with the fonts it goes with, not as Advanced: the operator's Catalog draft at 10:59, Neutral, Density and both fonts set back to the DMS default, reads 4 (fails when the group's $type adds a fifth)", () => {
    const pointers = [
      ...changed({ kind: "neutral", palette: "olive" }),
      ...changed({ kind: "density", percent: 120 }),
      "/tokens/base/font/$type",
      "/tokens/base/font/heading",
      "/tokens/base/font/sans",
    ];

    expect(ids(pointers, document({ neutral: "olive" }))).toEqual([
      ["neutral", 38],
      ["font:heading", 2],
      ["font:sans", 1],
      ["density", 1],
    ]);
    expect(ids(["/tokens/base/font/$type"])).toEqual([["advanced", 1]]);
  });

  it("reads the operator's Catalog draft, Neutral olive, the cards' corners, the density and the vision, as 4 settings", () => {
    const pointers = [
      ...changed({ kind: "neutral", palette: "olive" }),
      ...changed({
        kind: "atom",
        atom: "card",
        scope: "*",
        key: "radius",
        value: "2xl",
      }),
      ...changed({ kind: "density", percent: 120 }),
      "/vision",
    ];

    expect(ids(pointers, document({ neutral: "olive" }))).toEqual([
      ["neutral", 38],
      ["density", 1],
      ["vision", 1],
      ["atom:card:*", 1],
    ]);
  });
});

describe("a setting of the draft as a person reads it", () => {
  const t = (key: string, values?: Record<string, string | number>) =>
    [key, ...Object.values(values ?? {})].join(" ");
  const swatchOf = (palette: string) => `#${palette}`;
  const before: DesignDocument = {
    theme: { roles: { neutral: "slate" } },
    tokens: { base: {}, light: {}, dark: {} },
  };
  const after: DesignDocument = {
    theme: {
      roles: { neutral: "olive" },
      components: { card: { "*": { radius: "2xl" } } },
    },
    tokens: {
      base: {
        font: {
          sans: { $type: "fontFamily", $value: ["Inter", "sans-serif"] },
        },
        spacing: { $type: "dimension", $value: { value: 0.3, unit: "rem" } },
      },
      light: {},
      dark: {},
    },
  };

  it("names a setting as the inspector does, and shows its value before and after, the DMS default where the design sets none (fails when a value reads as JSON)", () => {
    expect(settingName({ kind: "font", slot: "sans" }, t)).toBe(
      "dms.mockup.design_system.draft.font_sans",
    );
    expect(settingName({ kind: "atom", atom: "card", scope: "*" }, t)).toBe(
      "dms.mockup.design_system.draft.atom dms.mockup.design_system.atom_card dms.mockup.design_system.draft.scope_all",
    );
    expect(settingText({ kind: "neutral" }, before, t, swatchOf)).toEqual({
      text: "slate",
      swatch: "#slate",
    });
    expect(settingText({ kind: "neutral" }, after, t, swatchOf)).toEqual({
      text: "olive",
      swatch: "#olive",
    });
    expect(
      settingText({ kind: "font", slot: "sans" }, before, t, swatchOf).text,
    ).toBe("dms.mockup.design_system.draft.default");
    expect(
      settingText({ kind: "font", slot: "sans" }, after, t, swatchOf).text,
    ).toBe("Inter");
    expect(settingText({ kind: "density" }, after, t, swatchOf).text).toBe(
      "dms.mockup.design_system.density_comfortable",
    );
    expect(
      settingText(
        { kind: "atom", atom: "card", scope: "*" },
        after,
        t,
        swatchOf,
      ).text,
    ).toBe("radius 2xl");
  });
});
