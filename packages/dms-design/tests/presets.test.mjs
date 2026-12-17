import assert from "node:assert/strict";
import test from "node:test";
import {
  compileDesign,
  DESIGN_PRESETS,
  DEVICE_FONT_FAMILIES,
  dmsDefaultDesign,
  leadingFontFamilies,
} from "../dist/index.js";
import {
  compilePreset,
  presetFolders,
  presetJson,
  presetSource,
} from "./helpers/presets.mjs";

const dms = dmsDefaultDesign();

/**
 * The resolver the builder writes into every design system it creates
 * (`RESOLVER` of `design-layout.ts` in `@antelopejs/dms`). The builder reads a
 * system whose resolver differs as read-only, so a preset that applies to a
 * project could never be edited there.
 */
const BUILDER_RESOLVER = {
  $schema: "https://www.designtokens.org/schemas/2025.10/resolver.json",
  version: "2025.10",
  sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
  modifiers: {
    theme: {
      default: "light",
      contexts: {
        light: [{ $ref: "light.tokens.json" }],
        dark: [{ $ref: "dark.tokens.json" }],
      },
    },
  },
  resolutionOrder: [{ $ref: "#/sets/base" }, { $ref: "#/modifiers/theme" }],
};

/** What `design_update` writes into `theme.json`; a preset leaves the rest, the brand and the vision, to the project. */
const THEME_KEYS = [
  "resolver",
  "colorModes",
  "roles",
  "inputRoles",
  "components",
];

const TOKEN_FILES = [
  "tokens/base.tokens.json",
  "tokens/light.tokens.json",
  "tokens/dark.tokens.json",
];

await test("DESIGN_PRESETS lists the folders of presets/, no more and no fewer; a folder left out of the list is never offered, and a listed preset without a folder fails the panel when it applies one", () => {
  assert.deepEqual([...presetFolders()].sort(), [...DESIGN_PRESETS].sort());
});

await test("each preset reads and compiles over the DMS default with no issue; a dangling alias, an incomplete role palette, a setting outside its choices or a token the reader refuses throws", () => {
  for (const preset of DESIGN_PRESETS) {
    assert.doesNotThrow(() => compilePreset(preset), preset);
  }
});

await test("each preset's resolver is the one the builder writes, since a project whose resolver differs becomes read-only in the builder; a preset that adds a modifier or renames a token file fails it", () => {
  for (const preset of DESIGN_PRESETS) {
    assert.deepEqual(
      presetJson(preset, "tokens/design.resolver.json"),
      BUILDER_RESOLVER,
      preset,
    );
  }
});

await test("each preset's theme.json holds only the fields design_update writes, and no token file holds $extensions, $schema or $ref; a preset that carries a brand, a vision or vendor data would replace the project's own on apply", () => {
  for (const preset of DESIGN_PRESETS) {
    const theme = presetJson(preset, "theme.json");
    assert.deepEqual(
      Object.keys(theme).filter((key) => !THEME_KEYS.includes(key)),
      [],
      `${preset} theme.json`,
    );
    assert.equal(theme["resolver"], "tokens/design.resolver.json", preset);
    for (const file of TOKEN_FILES) {
      assert.doesNotMatch(
        JSON.stringify(presetJson(preset, file)),
        /"\$(extensions|schema|ref)"/u,
        `${preset} ${file}`,
      );
    }
  }
});

await test("terminal supports only dark and the other four both modes; a terminal that still lists light would draw its dark-only look under a light mode", () => {
  assert.deepEqual(
    Object.fromEntries(
      DESIGN_PRESETS.map((preset) => [
        preset,
        compilePreset(preset).colorModes,
      ]),
    ),
    {
      clean: ["light", "dark"],
      editorial: ["light", "dark"],
      brutalist: ["light", "dark"],
      pastel: ["light", "dark"],
      terminal: ["dark"],
    },
  );
});

await test("each preset compiles to CSS of its own, apart from the DMS default and from every other preset; a preset left as the empty scaffold compiles to the default's CSS", () => {
  const styles = new Map([["default", compileDesign(dms.sources, dms).css]]);
  for (const preset of DESIGN_PRESETS) {
    styles.set(preset, compilePreset(preset).css);
  }

  assert.equal(new Set(styles.values()).size, styles.size);
});

await test("each preset names first only Geist, Geist Mono or a device font in every font token, so applying it downloads nothing; a hosted family such as Playfair Display or Inter in front of a stack does", () => {
  const offline = new Set(["Geist", "Geist Mono", ...DEVICE_FONT_FAMILIES]);
  for (const preset of DESIGN_PRESETS) {
    for (const { path, family } of leadingFontFamilies(presetSource(preset))) {
      assert.ok(offline.has(family), `${preset} ${path} names ${family}`);
    }
  }
});

/**
 * The compiled variable each look is known by: the choice that makes it that
 * look, which a token written under a path the compiler never reads would
 * leave at the default.
 *
 * @type {readonly (readonly [import("../dist/index.js").DesignPreset, "light" | "dark", string, RegExp])[]}
 */
const SIGNATURES = [
  ["clean", "light", "--ui-radius", /^0\.5rem$/u],
  ["clean", "light", "--dms-chart-grid-style", /^dashed$/u],
  ["clean", "light", "--dms-chart-marker-radius", /^calc\(infinity \* 1px\)$/u],
  [
    "editorial",
    "light",
    "--font-heading",
    /^"Georgia", "Times New Roman", serif$/u,
  ],
  [
    "editorial",
    "light",
    "--font-data",
    /^"Georgia", "Times New Roman", serif$/u,
  ],
  ["editorial", "dark", "--dms-chart-bar-radius", /^0$/u],
  ["brutalist", "light", "--border-width-thin", /^2px$/u],
  ["brutalist", "light", "--border-width-thick", /^3px$/u],
  ["brutalist", "light", "--font-weight-semibold", /^800$/u],
  ["brutalist", "light", "--dms-chart-series-fill", /^outlined$/u],
  ["pastel", "light", "--dms-chart-series-fill", /^gradient$/u],
  ["pastel", "dark", "--dms-chart-bar-radius", /^calc\(infinity \* 1px\)$/u],
  ["pastel", "light", "--dms-sidebar-frame", /^1px$/u],
  ["terminal", "dark", "--ui-radius", /^0rem$/u],
  ["terminal", "dark", "--radius-pill", /^0px$/u],
  ["terminal", "dark", "--font-sans", /^"Geist Mono"/u],
  ["terminal", "dark", "--font-heading", /^"Geist Mono"/u],
  ["terminal", "dark", "--font-data", /^"Geist Mono"/u],
  ["terminal", "dark", "--font-label", /^"Geist Mono"/u],
  ["terminal", "dark", "--dms-chart-series-fill", /^hatched$/u],
];

await test("each look's distinguishing choice reaches the compiled variables; a token or a component setting written under a name the compiler does not read leaves the look as the default", () => {
  for (const [preset, mode, variable, expected] of SIGNATURES) {
    const value = compilePreset(preset).resolved[mode][variable];
    assert.ok(
      value !== undefined,
      `${preset} ${mode} ${variable} is undeclared`,
    );
    assert.match(value, expected, `${preset} ${mode} ${variable}`);
  }
});

/**
 * @type {readonly (readonly [import("../dist/index.js").DesignPreset, readonly ("light" | "dark")[]])[]}
 */
const SOLID_NAV = [
  ["brutalist", ["light", "dark"]],
  ["terminal", ["dark"]],
];

await test("brutalist and terminal fill the active menu item with the accent fill, both the page's and the sidebar's, and pastel tints it; a preset that sets nav active on a scope the compiler skips draws the default tint", () => {
  for (const [preset, modes] of SOLID_NAV) {
    for (const mode of modes) {
      const values = compilePreset(preset).resolved[mode];
      assert.equal(
        values["--dms-nav-active-bg"],
        values["--dms-accent-fill"],
        `${preset} ${mode}`,
      );
      assert.equal(
        values["--dms-sidebar-nav-active-bg"],
        values["--dms-sidebar-active-fill"],
        `${preset} ${mode}`,
      );
    }
  }
  const { light } = compilePreset("pastel").resolved;
  assert.notEqual(light["--dms-nav-active-bg"], light["--dms-accent-fill"]);
});
