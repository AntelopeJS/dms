import assert from "node:assert/strict";
import test from "node:test";
import {
  compileDesign,
  dmsDefaultDesign,
  floatingSurfaceTexts,
  SETTING_CHOICES,
} from "../dist/index.js";
import { wcagContrast } from "./helpers/contrast.mjs";
import { blockOf, issuesOf, srgb, tokensDesign } from "./helpers/designs.mjs";

const dms = dmsDefaultDesign();

/**
 * @param {Record<string, unknown>} [components]
 * @param {object} [base]
 */
const compiledWith = (components = {}, base = {}) =>
  compileDesign(
    [...dms.sources, tokensDesign({ base, theme: { components } })],
    dms,
  );

const compiled = compiledWith();

/** @param {import("../dist/index.js").CompiledDesign} result */
const valueSets = ({ resolved, increasedContrast }) =>
  /** @type {const} */ ([
    ["light", resolved.light],
    ["dark", resolved.dark],
    ["light at increased contrast", increasedContrast.light],
    ["dark at increased contrast", increasedContrast.dark],
  ]);

const mixed = (/** @type {string} */ colour, /** @type {number} */ share) =>
  `color-mix(in srgb, ${colour} ${share}%, transparent)`;

/** The formulas of each translucency, the same text in light and in dark. */
const TRANSLUCENCY = {
  opaque: {
    "--dms-surface-card": "var(--ui-bg)",
    "--dms-surface-sidebar": "var(--dms-sidebar-bg)",
    "--dms-surface-header": "transparent",
    "--dms-surface-popover": "var(--ui-bg)",
    "--dms-surface-cover": "var(--dms-surface-card)",
    "--dms-surface-ground": "transparent",
    "--dms-surface-ground-layer": "none",
    "--dms-surface-page": "var(--ui-bg)",
  },
  frosted: {
    "--dms-surface-card": mixed("var(--ui-bg)", 80),
    "--dms-surface-sidebar": mixed("var(--dms-sidebar-bg)", 80),
    "--dms-surface-header": mixed("var(--ui-bg)", 40),
    "--dms-surface-popover": mixed("var(--ui-bg)", 98),
    "--dms-surface-cover": "var(--ui-bg)",
    "--dms-surface-ground": "var(--ui-bg-muted)",
    "--dms-surface-ground-layer": "var(--dms-canvas-layer)",
    "--dms-surface-page": "transparent",
  },
  glass: {
    "--dms-surface-card": mixed("var(--ui-bg)", 60),
    "--dms-surface-sidebar": mixed("var(--dms-sidebar-bg)", 60),
    "--dms-surface-header": mixed("var(--ui-bg)", 25),
    "--dms-surface-popover": mixed("var(--ui-bg)", 97),
    "--dms-surface-cover": "var(--ui-bg)",
    "--dms-surface-ground": "var(--ui-bg-muted)",
    "--dms-surface-ground-layer": "var(--dms-canvas-layer)",
    "--dms-surface-page": "transparent",
  },
};

const BLURS = {
  none: "none",
  sm: "blur(8px)",
  md: "blur(12px)",
  lg: "blur(16px)",
  xl: "blur(24px)",
};

const SURFACE_VARIABLES = [
  ...Object.keys(TRANSLUCENCY.opaque),
  "--dms-surface-backdrop",
];

/**
 * @param {import("../dist/index.js").CompiledDesign} result
 * @param {string} selector
 * @param {readonly string[]} names
 */
const cssValues = ({ css }, selector, names) => {
  const block = blockOf(css, selector);
  return names.map((name) => block.get(name));
};

await test("each translucency writes its eight formulas, the same text in light and dark, as the table says; a card that keeps another share, a popover that keeps the card's, a header that keeps the card's, a sidebar mixed over the page colour or a value that writes only some of the variables fails it", () => {
  const names = Object.keys(TRANSLUCENCY.opaque);
  assert.deepEqual(Object.keys(TRANSLUCENCY.glass), names);
  for (const [value, table] of Object.entries(TRANSLUCENCY)) {
    const result = compiledWith({
      surface: { "*": { translucency: value } },
    });
    for (const selector of [":root", ".dark"]) {
      assert.deepEqual(
        cssValues(result, selector, names),
        Object.values(table),
        `${value} ${selector}`,
      );
    }
  }
  assert.deepEqual(SETTING_CHOICES.translucency, Object.keys(TRANSLUCENCY));
});

await test("each blur step writes its backdrop filter, none being none and never blur(0), the same text in light and dark; a step off Tailwind's blur lengths, a zero blur for the first step or a blur that is left to the base block fails it", () => {
  assert.deepEqual(SETTING_CHOICES.blur, Object.keys(BLURS));
  for (const [step, filter] of Object.entries(BLURS)) {
    const result = compiledWith({ surface: { "*": { blur: step } } });
    for (const selector of [":root", ".dark"]) {
      assert.deepEqual(
        cssValues(result, selector, ["--dms-surface-backdrop"]),
        [filter],
        `${step} ${selector}`,
      );
    }
    assert.equal(
      blockOf(result.css, ":root, :host").has("--dms-surface-backdrop"),
      false,
      `${step} stays out of the base block`,
    );
    for (const [name, values] of valueSets(result)) {
      assert.equal(values["--dms-surface-backdrop"], filter, `${step} ${name}`);
    }
  }
  assert.doesNotMatch(compiled.css, /blur\(0/u);
});

await test("the default compiles to today's surfaces: the card the page colour, the sidebar its own colour, the header no fill, the popovers the page colour, no ground drawn behind the shell, the mockup's page the page colour and no backdrop blur, in every value set; a default that is translucent or blurs fails it", () => {
  for (const [name, values] of valueSets(compiled)) {
    assert.equal(
      values["--dms-surface-card"],
      values["--ui-bg"],
      `card ${name}`,
    );
    assert.equal(
      values["--dms-surface-popover"],
      values["--ui-bg"],
      `popover ${name}`,
    );
    assert.equal(
      values["--dms-surface-sidebar"],
      values["--dms-sidebar-bg"],
      `sidebar ${name}`,
    );
    assert.match(
      values["--dms-surface-ground"] ?? "",
      /^(?:transparent|rgba\(0, 0, 0, 0\))$/u,
      `ground ${name}`,
    );
    assert.equal(values["--dms-surface-ground-layer"], "none", name);
    assert.equal(
      values["--dms-surface-page"],
      values["--ui-bg"],
      `page ${name}`,
    );
    assert.equal(values["--dms-surface-backdrop"], "none", name);
    assert.match(
      values["--dms-surface-header"] ?? "",
      /^(?:transparent|rgba\(0, 0, 0, 0\))$/u,
      `header ${name}`,
    );
  }
  assert.deepEqual(cssValues(compiled, ":root", SURFACE_VARIABLES), [
    ...Object.values(TRANSLUCENCY.opaque),
    "none",
  ]);
  assert.deepEqual(
    cssValues(compiled, ".dark", SURFACE_VARIABLES),
    cssValues(compiled, ":root", SURFACE_VARIABLES),
  );
});

await test("a translucent surface resolves to its page colour at the share's alpha, the card at 0.6 in glass, the header at 0.25 and the popover at 0.97, and the ground to the canvas colour and layer, in every value set; a share read off another colour, or a ground that stays clear, fails it", () => {
  const glass = compiledWith({
    surface: { "*": { translucency: "glass" } },
    canvas: { "*": { backdrop: "aurora" } },
  });
  const frosted = compiledWith({
    surface: { "*": { translucency: "frosted" } },
  });
  /** @param {string} colour @param {string} alpha */
  const withAlpha = (colour, alpha) => {
    const [, red, green, blue] =
      /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/u.exec(colour) ?? [];
    return `rgba(${parseInt(red ?? "", 16)}, ${parseInt(green ?? "", 16)}, ${parseInt(blue ?? "", 16)}, ${alpha})`;
  };
  for (const [name, values] of valueSets(glass)) {
    const page = values["--ui-bg"] ?? "";
    assert.equal(
      values["--dms-surface-card"],
      withAlpha(page, "0.6"),
      `card ${name}`,
    );
    assert.equal(
      values["--dms-surface-popover"],
      withAlpha(page, "0.97"),
      `popover ${name}`,
    );
    assert.equal(
      values["--dms-surface-header"],
      withAlpha(page, "0.25"),
      `header ${name}`,
    );
    assert.equal(
      values["--dms-surface-sidebar"],
      withAlpha(values["--dms-sidebar-bg"] ?? "", "0.6"),
      `sidebar ${name}`,
    );
    assert.equal(
      values["--dms-surface-ground"],
      values["--ui-bg-muted"],
      `ground ${name}`,
    );
    assert.equal(
      values["--dms-surface-ground-layer"],
      values["--dms-canvas-layer"],
      `ground layer ${name}`,
    );
    assert.match(values["--dms-canvas-layer"] ?? "", /radial-gradient/u, name);
  }
  for (const [name, values] of valueSets(frosted)) {
    assert.equal(
      values["--dms-surface-card"],
      withAlpha(values["--ui-bg"] ?? "", "0.8"),
      `frosted card ${name}`,
    );
    assert.equal(
      values["--dms-surface-header"],
      withAlpha(values["--ui-bg"] ?? "", "0.4"),
      `frosted header ${name}`,
    );
  }
});

await test("a cover, what hides the content that scrolls under a pinned column or a sticky heading, is the card while the surfaces are opaque, so a token that pins the card pins it too, and the page colour whole, never translucent, in frosted and glass; a cover that follows the translucent card, or one that ignores the card's token while opaque, fails it", () => {
  for (const [name, values] of valueSets(compiled)) {
    assert.equal(
      values["--dms-surface-cover"],
      values["--dms-surface-card"],
      `opaque ${name}`,
    );
  }
  for (const value of ["frosted", "glass"]) {
    const result = compiledWith({ surface: { "*": { translucency: value } } });
    for (const [name, values] of valueSets(result)) {
      assert.match(
        values["--dms-surface-cover"] ?? "",
        /^#[\da-f]{6}$/u,
        `${value} ${name}`,
      );
      assert.equal(
        values["--dms-surface-cover"],
        values["--ui-bg"],
        `${value} ${name}`,
      );
    }
  }
  const pinned = compiledWith(
    {},
    {
      dms: {
        surface: { card: { $type: "color", $value: srgb("#102030") } },
      },
    },
  );
  for (const [name, values] of valueSets(pinned)) {
    assert.equal(values["--dms-surface-cover"], "#102030", name);
  }
});

const TEXT_VARIABLES = [
  "--ui-text-highlighted",
  "--ui-text",
  "--ui-text-toned",
  "--ui-text-muted",
  "--ui-text-dimmed",
  "--ui-primary",
  "--ui-secondary",
  "--ui-success",
  "--ui-warning",
  "--ui-error",
  "--ui-info",
];

await test("a frosted or glass popover keeps every text of the DMS default at 4.5:1 or more over content of any colour, in light and dark and at increased contrast, since it keeps more of its colour than a card; a share that lets a dimmed text meet a backdrop that nearly matches it fails it", () => {
  for (const value of ["frosted", "glass"]) {
    const result = compiledWith({ surface: { "*": { translucency: value } } });
    for (const [name, values] of valueSets(result)) {
      for (const text of TEXT_VARIABLES) {
        const backdrops = floatingSurfaceTexts(
          values,
          "--dms-surface-popover",
          text,
        );
        assert.ok(
          backdrops && backdrops.length > 0,
          `${value} ${name} ${text}`,
        );
        for (const backdrop of backdrops ?? []) {
          const ratio = wcagContrast(values[text] ?? "", backdrop);
          assert.ok(
            ratio >= 4.5,
            `${value} ${name} ${text} ${values[text]} on ${backdrop}: ${ratio}`,
          );
        }
      }
    }
  }
});

await test("the popover keeps a stronger share than the card in frosted and glass, 98 and 97 percent against 80 and 60, so it stays translucent but near opaque; a popover that follows the card's share fails it", () => {
  for (const [value, card, popover] of [
    ["frosted", 0.8, 0.98],
    ["glass", 0.6, 0.97],
  ]) {
    const result = compiledWith({ surface: { "*": { translucency: value } } });
    for (const [name, values] of valueSets(result)) {
      assert.ok(
        String(values["--dms-surface-card"]).endsWith(`, ${card})`),
        `${value} card ${name}`,
      );
      assert.ok(
        String(values["--dms-surface-popover"]).endsWith(`, ${popover})`),
        `${value} popover ${name}`,
      );
    }
  }
});

await test("the translucency and the blur are independent choices: one changes none of the other's variable, and the card's border and shadows stay as they are; a blur that also sets the card's colour, or a translucency that sets a backdrop, fails it", () => {
  const blurred = compiledWith({ surface: { "*": { blur: "xl" } } });
  assert.deepEqual(
    cssValues(blurred, ":root", Object.keys(TRANSLUCENCY.opaque)),
    Object.values(TRANSLUCENCY.opaque),
  );
  const glass = compiledWith({ surface: { "*": { translucency: "glass" } } });
  assert.deepEqual(cssValues(glass, ":root", ["--dms-surface-backdrop"]), [
    "none",
  ]);
  const both = compiledWith({
    surface: { "*": { translucency: "frosted", blur: "md" } },
  });
  assert.deepEqual(cssValues(both, ":root", SURFACE_VARIABLES), [
    ...Object.values(TRANSLUCENCY.frosted),
    "blur(12px)",
  ]);
  for (const result of [blurred, glass, both]) {
    assert.deepEqual(
      cssValues(result, ":root", [
        "--dms-card-border-width",
        "--dms-card-shadow",
        "--dms-control-shadow",
      ]),
      cssValues(compiled, ":root", [
        "--dms-card-border-width",
        "--dms-card-shadow",
        "--dms-control-shadow",
      ]),
    );
  }
});

await test("a colour token of dms.surface.card, sidebar, header or popover pins its variable over the choice, in the CSS and the resolved values, and a translucent card of a token keeps the token's alpha; a compiler that writes the choice's formula after the token fails it", () => {
  const result = compiledWith(
    { surface: { "*": { translucency: "glass" } } },
    {
      dms: {
        surface: {
          card: { $type: "color", $value: srgb("#102030", 0.5) },
          sidebar: { $type: "color", $value: srgb("#203040") },
          header: { $type: "color", $value: srgb("#304050", 0.2) },
          popover: { $type: "color", $value: srgb("#405060") },
        },
      },
    },
  );
  const pins = {
    "--dms-surface-card": "rgb(16 32 48 / 0.5)",
    "--dms-surface-sidebar": "#203040",
    "--dms-surface-header": "rgb(48 64 80 / 0.2)",
    "--dms-surface-popover": "#405060",
  };
  for (const selector of [":root", ".dark"]) {
    assert.deepEqual(
      cssValues(result, selector, Object.keys(pins)),
      Object.values(pins),
      selector,
    );
  }
  for (const [name, values] of valueSets(result)) {
    assert.equal(
      values["--dms-surface-card"],
      "rgba(16, 32, 48, 0.5)",
      `card ${name}`,
    );
    assert.equal(values["--dms-surface-sidebar"], "#203040", name);
    assert.equal(
      values["--dms-surface-ground-layer"],
      values["--dms-canvas-layer"],
      `the ground still follows the choice ${name}`,
    );
  }
});

await test("the two choices are settings of the surface under * only: an unknown value is refused with the list, a role scope or another atom's setting is refused, and each value of each key is accepted; a schema that takes any string, or the choice on the button, fails it", () => {
  const messages = (/** @type {Record<string, unknown>} */ components) =>
    issuesOf(() => compiledWith(components)).map(({ message }) => message);
  assert.ok(
    messages({ surface: { "*": { translucency: "clear" } } }).includes(
      "must be one of opaque, frosted, glass",
    ),
  );
  assert.ok(
    messages({ surface: { "*": { blur: "2xl" } } }).includes(
      "must be one of none, sm, md, lg, xl",
    ),
  );
  assert.deepEqual(
    messages({ surface: { primary: { translucency: "glass" } } }),
    ["this atom is tuned as a whole: its only scope is *"],
  );
  for (const components of [
    { button: { "*": { translucency: "glass" } } },
    { card: { "*": { blur: "sm" } } },
    { canvas: { "*": { translucency: "glass" } } },
  ]) {
    assert.throws(() => compiledWith(components), { name: "DesignError" });
  }
  for (const value of SETTING_CHOICES.translucency) {
    assert.doesNotThrow(
      () => compiledWith({ surface: { "*": { translucency: value } } }),
      value,
    );
  }
  for (const value of SETTING_CHOICES.blur) {
    assert.doesNotThrow(
      () => compiledWith({ surface: { "*": { blur: value } } }),
      value,
    );
  }
  const result = compiledWith({
    surface: { "*": { translucency: "glass", blur: "lg" } },
  });
  assert.deepEqual(result.ui, {});
  assert.equal(result.componentsCss, "");
});

await test("the surface variables stay out of the contract the DMS gives agents but the card's, which is already in it, and the card's description stays; a contract that lists the sidebar, header, popover, ground or backdrop variables fails it", () => {
  const contract = new Set(compiled.publicVariables.map(({ name }) => name));
  assert.equal(contract.has("--dms-surface-card"), true);
  for (const variable of SURFACE_VARIABLES.filter(
    (name) => name !== "--dms-surface-card",
  )) {
    assert.equal(contract.has(variable), false, variable);
  }
});
