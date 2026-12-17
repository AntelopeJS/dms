import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPONENT_ATOMS,
  compileDesign,
  dmsDefaultDesign,
  SETTING_CHOICES,
} from "../dist/index.js";
import { wcagContrast } from "./helpers/contrast.mjs";
import {
  blockOf,
  designOf,
  issuesOf,
  srgb,
  tokensDesign,
} from "./helpers/designs.mjs";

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

const SIDEBAR_FOLLOWS = {
  "--dms-sidebar-bg": "--dms-bg-sidebar",
  "--dms-sidebar-surface": "--ui-bg",
  "--dms-sidebar-field": "--dms-bg-field",
  "--dms-sidebar-text-highlighted": "--ui-text-highlighted",
  "--dms-sidebar-text": "--ui-text",
  "--dms-sidebar-text-toned": "--ui-text-toned",
  "--dms-sidebar-text-muted": "--ui-text-muted",
  "--dms-sidebar-text-dimmed": "--ui-text-dimmed",
  "--dms-sidebar-border": "--ui-border",
  "--dms-sidebar-hover": "--ui-bg-elevated",
  "--dms-sidebar-active": "--ui-primary",
  "--dms-sidebar-active-fill": "--dms-accent-fill",
  "--dms-sidebar-on-active": "--ui-on-primary",
};

const NAV_VARIABLES = ["bg", "bg-hover", "text", "border"];

const BAR_VARIABLES = ["bg", "bg-hover", "text", "icon", "underline", "border"];

/**
 * The active style of the horizontal menu, as its bar reads it: the parts are
 * the background, its hover, the label, the leading icon, the underline and
 * the border. Tinted is the underline and highlighted label the bar has
 * always drawn.
 * @type {Record<string, readonly string[]>}
 */
const BAR_TABLE = {
  tinted: [
    "transparent",
    "var(--ui-bg-elevated)",
    "var(--ui-text-highlighted)",
    "var(--ui-primary)",
    "var(--ui-primary)",
    "transparent",
  ],
  solid: [
    "var(--dms-accent-fill)",
    "var(--dms-accent-fill)",
    "var(--ui-on-primary)",
    "var(--ui-on-primary)",
    "transparent",
    "transparent",
  ],
  outline: [
    "transparent",
    "var(--ui-bg-elevated)",
    "var(--ui-primary)",
    "var(--ui-primary)",
    "transparent",
    "var(--ui-primary)",
  ],
};

/**
 * The nav's active style per choice, as the page and the sidebar read it.
 * @type {Record<string, Record<string, readonly [string, string, string, string]>>}
 */
const NAV_TABLE = {
  tinted: {
    "--dms-nav-active": [
      "color-mix(in srgb, var(--ui-primary) 10%, transparent)",
      "color-mix(in srgb, var(--ui-primary) 15%, transparent)",
      "var(--ui-primary)",
      "transparent",
    ],
    "--dms-sidebar-nav-active": [
      "color-mix(in srgb, var(--dms-sidebar-active) 10%, transparent)",
      "color-mix(in srgb, var(--dms-sidebar-active) 15%, transparent)",
      "var(--dms-sidebar-active)",
      "transparent",
    ],
  },
  solid: {
    "--dms-nav-active": [
      "var(--dms-accent-fill)",
      "var(--dms-accent-fill)",
      "var(--ui-on-primary)",
      "transparent",
    ],
    "--dms-sidebar-nav-active": [
      "var(--dms-sidebar-active-fill)",
      "var(--dms-sidebar-active-fill)",
      "var(--dms-sidebar-on-active)",
      "transparent",
    ],
  },
  outline: {
    "--dms-nav-active": [
      "transparent",
      "color-mix(in srgb, var(--ui-primary) 10%, transparent)",
      "var(--ui-primary)",
      "var(--ui-primary)",
    ],
    "--dms-sidebar-nav-active": [
      "transparent",
      "color-mix(in srgb, var(--dms-sidebar-active) 10%, transparent)",
      "var(--dms-sidebar-active)",
      "var(--dms-sidebar-active)",
    ],
  },
};

const LAYOUT_TABLE = {
  flush: {
    "--dms-sidebar-inset": "0px",
    "--dms-sidebar-radius": "0px",
    "--dms-sidebar-frame": "0px",
  },
  floating: {
    "--dms-sidebar-inset": "calc(var(--spacing, 0.25rem) * 2)",
    "--dms-sidebar-radius": "var(--radius-lg)",
    "--dms-sidebar-frame": "var(--border-width-thin)",
  },
};

const NAV_PREFIXES = ["--dms-nav-active", "--dms-sidebar-nav-active"];
const BAR_PREFIX = "--dms-nav-bar-active";

const NEW_VARIABLES = [
  ...Object.keys(SIDEBAR_FOLLOWS),
  ...Object.keys(LAYOUT_TABLE.flush),
  ...NAV_PREFIXES.flatMap((prefix) =>
    NAV_VARIABLES.map((name) => `${prefix}-${name}`),
  ),
  ...BAR_VARIABLES.map((name) => `${BAR_PREFIX}-${name}`),
];

/** @param {Record<string, unknown>} files */
const sourceOf = (files) => {
  const source = designOf(files);
  if (source === undefined) throw new Error("the design has no theme.json");
  return source;
};

/**
 * @param {import("../dist/index.js").CompiledDesign} result
 * @param {string} prefix
 * @param {readonly string[]} [names]
 * @returns {string[]}
 */
const rootValues = ({ css }, prefix, names = NAV_VARIABLES) => {
  const block = blockOf(css, ":root");
  return names.map((name) => block.get(`${prefix}-${name}`) ?? "");
};

await test("the default compile resolves each sidebar input to the value of the page variable it follows, in light, in dark and at increased contrast; an input that is declared with a colour of its own, reads another variable, or drops the dark scheme fails it", () => {
  for (const [name, values] of valueSets(compiled)) {
    for (const [input, page] of Object.entries(SIDEBAR_FOLLOWS)) {
      assert.ok(values[page] !== undefined, `${page} ${name}`);
      assert.equal(values[input], values[page], `${input} ${name}`);
    }
  }
  assert.notEqual(
    compiled.resolved.dark["--dms-sidebar-bg"],
    compiled.resolved.light["--dms-sidebar-bg"],
  );
  assert.notEqual(
    compiled.increasedContrast.dark["--dms-sidebar-text-muted"],
    compiled.resolved.dark["--dms-sidebar-text-muted"],
  );
});

await test("a sidebar input and a nav or layout output are declared in the light and the dark blocks, not in the base block, so a .dark set on a part of the page resolves them again from that part's colours; a formula that sits in the base block only keeps the light colours inside a dark part", () => {
  const base = blockOf(compiled.css, ":root, :host");
  const light = blockOf(compiled.css, ":root");
  const dark = blockOf(compiled.css, ".dark");
  for (const variable of NEW_VARIABLES) {
    assert.equal(base.has(variable), false, `${variable} in base`);
    assert.ok(light.has(variable), `${variable} in light`);
    assert.ok(dark.has(variable), `${variable} in dark`);
  }
});

await test("the default compile gives the tinted nav and the flush sidebar in both contexts, and every new variable resolves to a color or a length in light and dark, with no var() left; a default that picks another style or layout, or leaves a variable unresolved for a mockup frame, fails it", () => {
  for (const [prefix, [bg, hover, text, border]] of Object.entries(
    NAV_TABLE["tinted"] ?? {},
  )) {
    assert.deepEqual(rootValues(compiled, prefix), [bg, hover, text, border]);
  }
  assert.deepEqual(
    rootValues(compiled, BAR_PREFIX, BAR_VARIABLES),
    BAR_TABLE["tinted"],
  );
  const light = blockOf(compiled.css, ":root");
  for (const [variable, value] of Object.entries(LAYOUT_TABLE.flush)) {
    assert.equal(light.get(variable), value);
  }
  for (const [name, values] of valueSets(compiled)) {
    for (const variable of NEW_VARIABLES) {
      const value = values[variable];
      assert.ok(value !== undefined, `${variable} ${name}`);
      assert.doesNotMatch(value, /var\(/u, `${variable} ${name}`);
    }
  }
  for (const values of [compiled.resolved.light, compiled.resolved.dark]) {
    for (const prefix of NAV_PREFIXES) {
      assert.equal(values[`${prefix}-text`], values["--ui-primary"]);
      assert.match(
        values[`${prefix}-bg`] ?? "",
        /^rgba\(\d+, \d+, \d+, 0\.1\)$/u,
      );
      assert.match(
        values[`${prefix}-bg-hover`] ?? "",
        /^rgba\(\d+, \d+, \d+, 0\.15\)$/u,
      );
      assert.equal(values[`${prefix}-border`], "rgba(0, 0, 0, 0)");
    }
    assert.equal(values[`${BAR_PREFIX}-text`], values["--ui-text-highlighted"]);
    assert.equal(values[`${BAR_PREFIX}-icon`], values["--ui-primary"]);
    assert.equal(values[`${BAR_PREFIX}-underline`], values["--ui-primary"]);
    assert.equal(values[`${BAR_PREFIX}-bg-hover`], values["--ui-bg-elevated"]);
    assert.equal(values[`${BAR_PREFIX}-bg`], "rgba(0, 0, 0, 0)");
    for (const variable of Object.keys(LAYOUT_TABLE.flush)) {
      assert.equal(values[variable], "0px");
    }
  }
});

await test("nav active solid and outline give the table's values in the page's context and the sidebar's, in the CSS and in the resolved values; a style that swaps its fill and its tint, reads the page's colours in the sidebar, or leaves the border out fails it", () => {
  for (const style of /** @type {const} */ (["solid", "outline"])) {
    const result = compiledWith({ nav: { "*": { active: style } } });
    for (const [prefix, [bg, hover, text, border]] of Object.entries(
      NAV_TABLE[style] ?? {},
    )) {
      assert.deepEqual(
        rootValues(result, prefix),
        [bg, hover, text, border],
        `${style} ${prefix}`,
      );
    }
    assert.deepEqual(
      rootValues(result, BAR_PREFIX, BAR_VARIABLES),
      BAR_TABLE[style],
      `${style} bar`,
    );
    for (const [name, values] of valueSets(result)) {
      for (const variable of NEW_VARIABLES) {
        assert.ok(
          values[variable] !== undefined,
          `${style} ${variable} ${name}`,
        );
      }
    }
  }
  const solid = compiledWith({ nav: { "*": { active: "solid" } } }).resolved;
  for (const values of [solid.light, solid.dark]) {
    assert.equal(values["--dms-nav-active-bg"], values["--dms-accent-fill"]);
    assert.equal(values["--dms-nav-active-text"], values["--ui-on-primary"]);
    assert.equal(
      values["--dms-sidebar-nav-active-bg"],
      values["--dms-sidebar-active-fill"],
    );
    assert.equal(
      values["--dms-sidebar-nav-active-text"],
      values["--dms-sidebar-on-active"],
    );
  }
  for (const values of [solid.light, solid.dark]) {
    assert.equal(values[`${BAR_PREFIX}-bg`], values["--dms-accent-fill"]);
    assert.equal(values[`${BAR_PREFIX}-text`], values["--ui-on-primary"]);
    assert.equal(values[`${BAR_PREFIX}-icon`], values["--ui-on-primary"]);
    assert.equal(values[`${BAR_PREFIX}-underline`], "rgba(0, 0, 0, 0)");
  }
  const outline = compiledWith({
    nav: { "*": { active: "outline" } },
  }).resolved;
  for (const values of [outline.light, outline.dark]) {
    assert.equal(values[`${BAR_PREFIX}-border`], values["--ui-primary"]);
    assert.equal(values[`${BAR_PREFIX}-underline`], "rgba(0, 0, 0, 0)");
    assert.equal(values[`${BAR_PREFIX}-text`], values["--ui-primary"]);
    assert.equal(values["--dms-nav-active-bg"], "rgba(0, 0, 0, 0)");
    assert.equal(values["--dms-nav-active-border"], values["--ui-primary"]);
    assert.match(
      values["--dms-sidebar-nav-active-bg-hover"] ?? "",
      /^rgba\(\d+, \d+, \d+, 0\.1\)$/u,
    );
  }
});

await test("the horizontal bar reads the page's colours in every style, never the sidebar's, and a style gives every part of the bar and no part more; a bar that follows the sidebar's scheme, drops its underline in the tinted style or draws a part in one style only fails it", () => {
  for (const style of SETTING_CHOICES.active) {
    const result = compiledWith({ nav: { "*": { active: style } } });
    const light = blockOf(result.css, ":root");
    const declared = [...light.keys()].filter((name) =>
      name.startsWith(`${BAR_PREFIX}-`),
    );
    assert.deepEqual(
      declared.sort(),
      BAR_VARIABLES.map((name) => `${BAR_PREFIX}-${name}`).sort(),
      style,
    );
    for (const name of declared) {
      assert.doesNotMatch(light.get(name) ?? "", /--dms-sidebar/u, name);
    }
  }
});

await test("sidebar layout floating gives the inset, radius and frame of the table, which resolve to lengths and follow the density and the radius unit; a floating layout that reads a variable no source declares, or a flush one that keeps the inset, fails it", () => {
  const floating = compiledWith({ sidebar: { "*": { layout: "floating" } } });
  const light = blockOf(floating.css, ":root");
  for (const [variable, value] of Object.entries(LAYOUT_TABLE.floating)) {
    assert.equal(light.get(variable), value);
  }
  for (const values of [floating.resolved.light, floating.resolved.dark]) {
    assert.deepEqual(
      [
        values["--dms-sidebar-inset"],
        values["--dms-sidebar-radius"],
        values["--dms-sidebar-frame"],
      ],
      ["calc(0.25rem * 2)", "calc(calc(0.5rem / 1.5) * 2)", "1px"],
    );
  }
  const dense = compiledWith(
    { sidebar: { "*": { layout: "floating" } } },
    { spacing: { $type: "dimension", $value: { value: 0.2, unit: "rem" } } },
  );
  assert.equal(dense.resolved.light["--dms-sidebar-inset"], "calc(0.2rem * 2)");
  const flush = compiledWith({ sidebar: { "*": { layout: "flush" } } });
  assert.equal(flush.css, compiled.css);
});

await test("a design system that sets dms.sidebar.active-fill and dms.sidebar.on-active gets both, and one that veils its accent fill and declares its own accent ink still compiles, its sidebar ink following that ink; an on-colour the compiler chooses on the sidebar's fill, which refuses the veiled fill and overrides the design's own ink, fails it", () => {
  const fill = "#14143c";
  const ink = "#f4f4ff";
  const set = compiledWith(
    {},
    {
      dms: {
        sidebar: {
          "active-fill": { $type: "color", $value: srgb(fill) },
          "on-active": { $type: "color", $value: srgb(ink) },
        },
      },
    },
  );
  for (const [name, values] of valueSets(set)) {
    assert.equal(values["--dms-sidebar-active-fill"], fill, name);
    assert.equal(values["--dms-sidebar-on-active"], ink, name);
    assert.ok(wcagContrast(ink, fill) >= 4.5, name);
  }
  const ownInk = "#101010";
  const veiled = compiledWith(
    {},
    {
      dms: {
        "accent-fill": { $type: "color", $value: srgb("#336699", 0.5) },
        "accent-on-fill": { $type: "color", $value: srgb(ownInk) },
      },
    },
  );
  for (const [name, values] of valueSets(veiled)) {
    assert.equal(values["--dms-sidebar-on-active"], ownInk, name);
  }
});

await test("a token of an output variable wins over the choice in the CSS and the resolved values, and leaves the other outputs of the choice alone; a compiler that writes the formula after the token, or drops the whole choice for one pinned variable, fails it", () => {
  const result = compiledWith(
    {
      nav: { "*": { active: "solid" } },
      sidebar: { "*": { layout: "floating" } },
    },
    {
      dms: {
        nav: { active: { bg: { $type: "color", $value: srgb("#ff0000") } } },
        sidebar: {
          inset: { $type: "dimension", $value: { value: 1, unit: "rem" } },
        },
      },
    },
  );
  const light = blockOf(result.css, ":root");
  assert.equal(light.get("--dms-nav-active-bg"), "#ff0000");
  assert.equal(light.get("--dms-nav-active-text"), "var(--ui-on-primary)");
  assert.equal(light.get("--dms-sidebar-inset"), "1rem");
  assert.equal(light.get("--dms-sidebar-radius"), "var(--radius-lg)");
  for (const [name, values] of valueSets(result)) {
    assert.equal(values["--dms-nav-active-bg"], "#ff0000", name);
    assert.equal(
      values["--dms-nav-active-text"],
      values["--ui-on-primary"],
      name,
    );
    assert.equal(values["--dms-sidebar-inset"], "1rem", name);
  }
});

await test("sidebar and nav are atoms of the closed list tuned as a whole: an unknown value, a scope other than *, a stepped setting or another atom's setting is refused with the reason, and a valid choice adds no rule, no ui config and no surface rule; a schema that takes any string, a role scope or a radius on the sidebar fails it", () => {
  const messages = (/** @type {Record<string, unknown>} */ components) =>
    issuesOf(() => compiledWith(components)).map(({ message }) => message);
  assert.ok(
    messages({ nav: { "*": { active: "ghost" } } }).includes(
      "must be one of tinted, solid, outline",
    ),
  );
  assert.ok(
    messages({ sidebar: { "*": { layout: "wide" } } }).includes(
      "must be one of flush, floating",
    ),
  );
  for (const components of [
    { sidebar: { primary: { layout: "flush" } } },
    { nav: { "primary-solid": { active: "solid" } } },
  ]) {
    assert.deepEqual(messages(components), [
      "this atom is tuned as a whole: its only scope is *",
    ]);
  }
  for (const components of [
    { sidebar: { "*": { radius: "lg" } } },
    { sidebar: { "*": { fill: "soft" } } },
    { sidebar: { "*": { active: "solid" } } },
    { nav: { "*": { layout: "flush" } } },
    { nav: { "*": { padX: "2" } } },
    { button: { "*": { layout: "flush" } } },
    { card: { "*": { active: "solid" } } },
  ]) {
    assert.throws(() => compiledWith(components), { name: "DesignError" });
  }
  const result = compiledWith({
    sidebar: { "*": { layout: "floating" } },
    nav: { "*": { active: "outline" } },
  });
  assert.deepEqual(result.ui, {});
  assert.equal(result.componentsCss, "");
  assert.doesNotMatch(
    result.css,
    /@layer utilities|dms-atom--(sidebar|nav)|data-dms-atom~="(sidebar|nav)"/u,
  );
});

await test("the closed list names the sidebar and the nav with their one key each and the DMS default has a variable set for every value of every choice, each declaring the same variables; a value that lacks a variable, so the choice leaves the other value's behind, fails it", () => {
  const { sidebar, nav } = dms.choiceFormulas;
  assert.deepEqual(COMPONENT_ATOMS.get("sidebar")?.keys, ["layout"]);
  assert.deepEqual(COMPONENT_ATOMS.get("nav")?.keys, ["active"]);
  assert.equal(COMPONENT_ATOMS.get("sidebar")?.scoped, false);
  assert.equal(COMPONENT_ATOMS.get("nav")?.scoped, false);
  assert.deepEqual(SETTING_CHOICES.layout, ["flush", "floating"]);
  assert.deepEqual(SETTING_CHOICES.active, ["tinted", "solid", "outline"]);
  for (const [key, table] of /** @type {const} */ ([
    ["layout", sidebar.layout],
    ["active", nav.active],
  ])) {
    assert.deepEqual(Object.keys(table), [...SETTING_CHOICES[key]]);
    const [first, ...rest] = Object.values(table).map((variables) =>
      Object.keys(variables).sort(),
    );
    for (const names of rest) assert.deepEqual(names, first);
  }
});

await test("compileDesign without the DMS layer declares none of the new variables, with the settings or without; a compiler that adds the choice variables itself fails it", () => {
  const bare = compileDesign([
    sourceOf({
      "theme.json": {
        components: {
          sidebar: { "*": { layout: "floating" } },
          nav: { "*": { active: "solid" } },
        },
      },
    }),
  ]);
  assert.doesNotMatch(bare.css, /--dms-(sidebar|nav)/u);
  for (const values of [bare.resolved.light, bare.resolved.dark]) {
    assert.deepEqual(
      Object.keys(values).filter((name) => /^--dms-(sidebar|nav)/u.test(name)),
      [],
    );
  }
  assert.equal(bare.css, compileDesign([sourceOf({ "theme.json": {} })]).css);
});
