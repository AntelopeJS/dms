import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPONENT_ATOMS,
  compileDesign,
  dmsDefaultDesign,
  SETTING_CHOICES,
} from "../dist/index.js";
import {
  blockOf,
  designOf,
  issuesOf,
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

const NO_SHADOW = "0 0 #0000";

const FOLLOWS = {
  "--dms-card-border-width": "--border-width-thin",
  "--dms-card-shadow": "--dms-shadow-card",
  "--dms-control-shadow": "--shadow-xs",
  "--dms-control-shadow-tile": "--shadow-sm",
  "--dms-icon-well-radius": "--radius-lg",
  "--dms-icon-well-radius-sm": "--radius-md",
};

const OUTPUTS = [...Object.keys(FOLLOWS), "--dms-control-shadow-flat"];

const SHADOW_VARIABLES = [
  "--dms-shadow-hard",
  "--dms-shadow-diffuse",
  "--dms-shadow-glow",
];

const WELL_TABLE = {
  rounded: ["var(--radius-lg)", "var(--radius-md)"],
  circle: ["calc(infinity * 1px)", "calc(infinity * 1px)"],
  square: ["0px", "0px"],
};

const BORDER_TABLE = {
  thin: "var(--border-width-thin)",
  thick: "var(--border-width-thick)",
  none: "0px",
};

const CARD_TABLE = {
  soft: "var(--dms-shadow-card)",
  none: NO_SHADOW,
  hard: "var(--dms-shadow-hard)",
  diffuse: "var(--dms-shadow-diffuse)",
  glow: "var(--dms-shadow-glow)",
};

const CONTROL_TABLE = {
  soft: ["var(--shadow-xs)", NO_SHADOW, "var(--shadow-sm)"],
  none: [NO_SHADOW, NO_SHADOW, NO_SHADOW],
  hard: Array(3).fill("var(--dms-shadow-hard)"),
  diffuse: Array(3).fill("var(--dms-shadow-diffuse)"),
  glow: Array(3).fill("var(--dms-shadow-glow)"),
};

const CONTROL_VARIABLES = [
  "--dms-control-shadow",
  "--dms-control-shadow-flat",
  "--dms-control-shadow-tile",
];

/**
 * @param {import("../dist/index.js").CompiledDesign} result
 * @param {readonly string[]} names
 * @returns {(string | undefined)[]}
 */
const rootValues = ({ css }, names) => {
  const block = blockOf(css, ":root");
  return names.map((name) => block.get(name));
};

const shadowToken = (/** @type {number} */ offset) => ({
  $type: "shadow",
  $value: {
    color: { colorSpace: "srgb", components: [0, 0, 0], alpha: 0.5 },
    offsetX: { value: offset, unit: "px" },
    offsetY: { value: offset, unit: "px" },
    blur: { value: 0, unit: "px" },
    spread: { value: 0, unit: "px" },
  },
});

const SHADOW_OF = (/** @type {number} */ offset) =>
  `${offset}px ${offset}px 0px 0px rgb(0 0 0 / 0.5)`;

await test("the default compile gives each output the value of the page variable it follows, in light, in dark and at increased contrast, and none of the three shadow styles' variables are left to the base block; a default that picks another style, a wider radius for the wells or a border of its own width fails it", () => {
  for (const [name, values] of valueSets(compiled)) {
    for (const [output, page] of Object.entries(FOLLOWS)) {
      assert.ok(values[page] !== undefined, `${page} ${name}`);
      assert.equal(values[output], values[page], `${output} ${name}`);
    }
    assert.equal(values["--dms-control-shadow-flat"], NO_SHADOW, name);
  }
  const base = blockOf(compiled.css, ":root, :host");
  const light = blockOf(compiled.css, ":root");
  const dark = blockOf(compiled.css, ".dark");
  for (const variable of [...OUTPUTS, ...SHADOW_VARIABLES]) {
    assert.equal(base.has(variable), false, `${variable} in base`);
    assert.ok(light.has(variable), `${variable} in light`);
    assert.ok(dark.has(variable), `${variable} in dark`);
  }
  assert.deepEqual(rootValues(compiled, OUTPUTS), [
    "var(--border-width-thin)",
    "var(--dms-shadow-card)",
    "var(--shadow-xs)",
    "var(--shadow-sm)",
    "var(--radius-lg)",
    "var(--radius-md)",
    NO_SHADOW,
  ]);
});

await test("a style that casts no shadow compiles each shadow output to a zero shadow, never `none`, since a Tailwind shadow class lays the output in one comma list with the ring and the inset highlight and `none` in that list voids the whole box-shadow; an output written `none` fails it", () => {
  const none = { cardShadow: "none", controlShadow: "none" };
  const shadows = OUTPUTS.filter((output) => output.includes("shadow"));
  for (const [name, values] of valueSets(
    compiledWith({ surface: { "*": none } }),
  )) {
    for (const output of shadows)
      assert.equal(values[output], NO_SHADOW, `${output} ${name}`);
  }
});

await test("the three shadow styles draw as the table says, the hard one in the strongest text color and the diffuse and glow ones in the primary color, lighter in light and from step 400 in dark; a hard shadow that blurs, a diffuse one that reads one primary step in both schemes, or a glow without its ring fails it", () => {
  const { light, dark } = compiled.resolved;
  assert.equal(
    light["--dms-shadow-hard"],
    `4px 4px 0 0 ${light["--ui-text-highlighted"]}`,
  );
  assert.equal(
    dark["--dms-shadow-hard"],
    `4px 4px 0 0 ${dark["--ui-text-highlighted"]}`,
  );
  assert.notEqual(light["--dms-shadow-hard"], dark["--dms-shadow-hard"]);
  const lightCss = blockOf(compiled.css, ":root");
  const darkCss = blockOf(compiled.css, ".dark");
  assert.equal(
    lightCss.get("--dms-shadow-diffuse"),
    "0 12px 32px -8px color-mix(in srgb, var(--ui-color-primary-600) 30%, transparent)",
  );
  assert.equal(
    darkCss.get("--dms-shadow-diffuse"),
    "0 12px 32px -8px color-mix(in srgb, var(--ui-color-primary-400) 35%, transparent)",
  );
  assert.equal(
    lightCss.get("--dms-shadow-glow"),
    "0 0 0 1px color-mix(in srgb, var(--ui-color-primary-500) 35%, transparent), 0 0 24px color-mix(in srgb, var(--ui-color-primary-500) 30%, transparent)",
  );
  assert.equal(
    darkCss.get("--dms-shadow-glow"),
    "0 0 0 1px color-mix(in srgb, var(--ui-color-primary-400) 35%, transparent), 0 0 24px color-mix(in srgb, var(--ui-color-primary-400) 30%, transparent)",
  );
  for (const variable of SHADOW_VARIABLES) {
    assert.doesNotMatch(light[variable] ?? "", /var\(|color-mix/u, variable);
    assert.doesNotMatch(dark[variable] ?? "", /var\(|color-mix/u, variable);
  }
  assert.notEqual(light["--dms-shadow-diffuse"], dark["--dms-shadow-diffuse"]);
});

await test("the icon wells' corners give their two radii of the table, the border its width and the shadows theirs, each resolving to a length or a shadow with no var() left; a choice that leaves the small radius to the default, writes none for a shadow that casts nothing, or drops a variable fails it", () => {
  for (const [form, [large, small]] of Object.entries(WELL_TABLE)) {
    const result = compiledWith({ iconWell: { "*": { corners: form } } });
    assert.deepEqual(
      rootValues(result, [
        "--dms-icon-well-radius",
        "--dms-icon-well-radius-sm",
      ]),
      [large, small],
      form,
    );
    for (const [name, values] of valueSets(result)) {
      for (const variable of [
        "--dms-icon-well-radius",
        "--dms-icon-well-radius-sm",
      ]) {
        assert.doesNotMatch(
          values[variable] ?? "var(",
          /var\(/u,
          `${form} ${variable} ${name}`,
        );
      }
    }
  }
  for (const [border, width] of Object.entries(BORDER_TABLE)) {
    const result = compiledWith({ surface: { "*": { border } } });
    assert.deepEqual(rootValues(result, ["--dms-card-border-width"]), [width]);
    assert.deepEqual(
      rootValues(result, ["--dms-card-shadow", ...CONTROL_VARIABLES]),
      rootValues(compiled, ["--dms-card-shadow", ...CONTROL_VARIABLES]),
      `${border} leaves the shadows alone`,
    );
  }
  assert.equal(
    compiledWith({ surface: { "*": { border: "thick" } } }).resolved.light[
      "--dms-card-border-width"
    ],
    "calc(1px * 2)",
  );
  assert.equal(
    compiledWith({ surface: { "*": { border: "none" } } }).resolved.dark[
      "--dms-card-border-width"
    ],
    "0px",
  );
  for (const [style, shadow] of Object.entries(CARD_TABLE)) {
    const result = compiledWith({ surface: { "*": { cardShadow: style } } });
    assert.deepEqual(
      rootValues(result, ["--dms-card-shadow"]),
      [shadow],
      style,
    );
    assert.deepEqual(
      rootValues(result, CONTROL_VARIABLES),
      rootValues(compiled, CONTROL_VARIABLES),
      `${style} card shadow leaves the controls alone`,
    );
  }
});

await test("the shadow of the controls is a table of the style by the part: soft keeps the shadow of the raised controls and of the pill tabs' tile and casts none on the other boxed buttons, none casts nothing and each other style casts its one shadow on all three; a style that gives the flat buttons the raised shadow, or writes none, fails it", () => {
  for (const [style, parts] of Object.entries(CONTROL_TABLE)) {
    const result = compiledWith({ surface: { "*": { controlShadow: style } } });
    assert.deepEqual(rootValues(result, CONTROL_VARIABLES), parts, style);
    assert.deepEqual(
      rootValues(result, ["--dms-card-shadow"]),
      rootValues(compiled, ["--dms-card-shadow"]),
      `${style} control shadow leaves the cards alone`,
    );
    for (const [name, values] of valueSets(result)) {
      for (const variable of CONTROL_VARIABLES) {
        assert.ok(
          values[variable] !== undefined,
          `${style} ${variable} ${name}`,
        );
        assert.notEqual(
          values[variable],
          "none",
          `${style} ${variable} ${name}`,
        );
      }
    }
  }
  for (const style of SETTING_CHOICES.controlShadow) {
    const result = compiledWith({
      surface: { "*": { cardShadow: style, controlShadow: style } },
    });
    for (const value of rootValues(result, [
      "--dms-card-shadow",
      ...CONTROL_VARIABLES,
    ])) {
      assert.notEqual(value, "none", style);
    }
  }
  const { light, dark } = compiledWith({
    surface: { "*": { controlShadow: "hard" } },
  }).resolved;
  for (const values of [light, dark]) {
    assert.equal(values["--dms-control-shadow"], values["--dms-shadow-hard"]);
    assert.equal(
      values["--dms-control-shadow-flat"],
      values["--dms-shadow-hard"],
    );
    assert.equal(
      values["--dms-control-shadow-tile"],
      values["--dms-shadow-hard"],
    );
  }
});

await test("a design system's shadow token pins a style's shape or an output of the surface in the CSS and the resolved values, in light and dark, and leaves the other outputs of the choice alone; a compiler that refuses a shadow token over a formula, writes the formula after the token or drops the whole choice for one pinned variable fails it", () => {
  const result = compiledWith(
    { surface: { "*": { cardShadow: "hard", controlShadow: "hard" } } },
    {
      dms: {
        "shadow-hard": shadowToken(6),
        "control-shadow-flat": shadowToken(2),
      },
    },
  );
  const light = blockOf(result.css, ":root");
  const dark = blockOf(result.css, ".dark");
  assert.equal(light.get("--dms-shadow-hard"), SHADOW_OF(6));
  assert.equal(light.get("--dms-control-shadow-flat"), SHADOW_OF(2));
  assert.equal(light.get("--dms-card-shadow"), "var(--dms-shadow-hard)");
  assert.equal(light.get("--dms-control-shadow"), "var(--dms-shadow-hard)");
  assert.equal(
    light.get("--dms-control-shadow-tile"),
    "var(--dms-shadow-hard)",
  );
  for (const block of [light, dark]) {
    assert.doesNotMatch(
      block.get("--dms-shadow-hard") ?? "",
      /--ui-text-highlighted/u,
    );
  }
  const pinned = "6px 6px 0px 0px rgba(0, 0, 0, 0.5)";
  for (const values of [result.resolved.light, result.resolved.dark]) {
    assert.equal(values["--dms-shadow-hard"], pinned);
    assert.equal(values["--dms-card-shadow"], pinned);
    assert.equal(values["--dms-control-shadow"], pinned);
    assert.equal(values["--dms-control-shadow-tile"], pinned);
    assert.equal(
      values["--dms-control-shadow-flat"],
      "2px 2px 0px 0px rgba(0, 0, 0, 0.5)",
    );
  }
  for (const style of /** @type {const} */ (["diffuse", "glow"])) {
    const variable = `--dms-shadow-${style}`;
    const pinnedStyle = compiledWith(
      { surface: { "*": { cardShadow: style } } },
      { dms: { [`shadow-${style}`]: shadowToken(3) } },
    );
    assert.equal(
      blockOf(pinnedStyle.css, ":root").get(variable),
      SHADOW_OF(3),
      style,
    );
    assert.equal(
      blockOf(pinnedStyle.css, ".dark").get(variable),
      SHADOW_OF(3),
      style,
    );
    assert.equal(
      pinnedStyle.resolved.dark["--dms-card-shadow"],
      "3px 3px 0px 0px rgba(0, 0, 0, 0.5)",
      style,
    );
  }
  const card = compiledWith(
    { surface: { "*": { cardShadow: "glow" } } },
    { dms: { "card-shadow": shadowToken(1) } },
  );
  assert.equal(
    blockOf(card.css, ":root").get("--dms-card-shadow"),
    SHADOW_OF(1),
  );
  assert.equal(
    blockOf(card.css, ":root").get("--dms-card-border-width"),
    "var(--border-width-thin)",
  );
});

await test("the three shadow styles join the contract the DMS gives agents with what each is for, and a token of one keeps its name; a style left out of the contract, or one without a description, fails it", () => {
  const contract = new Map(
    compiled.publicVariables.map((variable) => [variable.name, variable]),
  );
  for (const variable of SHADOW_VARIABLES) {
    const entry = contract.get(variable);
    assert.ok(entry !== undefined, variable);
    assert.match(entry.description ?? "", /shadow of cards and controls/u);
    assert.equal(entry.token, undefined);
  }
  const pinned = compiledWith({}, { dms: { "shadow-hard": shadowToken(6) } });
  assert.equal(
    pinned.publicVariables.find(({ name }) => name === "--dms-shadow-hard")
      ?.token,
    "dms.shadow-hard",
  );
  for (const output of OUTPUTS) {
    assert.equal(contract.has(output), false, `${output} is not public`);
  }
});

await test("iconWell and surface are atoms of the closed list tuned as a whole: an unknown value, a scope other than *, a stepped setting or another atom's setting is refused with the reason, and a valid choice adds no rule, no ui config and no surface rule; a schema that takes any string, a role scope or a radius on the wells fails it", () => {
  const messages = (/** @type {Record<string, unknown>} */ components) =>
    issuesOf(() => compiledWith(components)).map(({ message }) => message);
  assert.ok(
    messages({ iconWell: { "*": { corners: "oval" } } }).includes(
      "must be one of rounded, circle, square",
    ),
  );
  assert.ok(
    messages({ surface: { "*": { border: "double" } } }).includes(
      "must be one of thin, thick, none",
    ),
  );
  for (const key of ["cardShadow", "controlShadow"]) {
    assert.ok(
      messages({ surface: { "*": { [key]: "inset" } } }).includes(
        "must be one of soft, none, hard, diffuse, glow",
      ),
      key,
    );
  }
  for (const components of [
    { iconWell: { primary: { corners: "circle" } } },
    { surface: { "primary-solid": { border: "none" } } },
  ]) {
    assert.deepEqual(messages(components), [
      "this atom is tuned as a whole: its only scope is *",
    ]);
  }
  for (const components of [
    { iconWell: { "*": { radius: "lg" } } },
    { iconWell: { "*": { border: "thin" } } },
    { iconWell: { "*": { fill: "soft" } } },
    { surface: { "*": { corners: "circle" } } },
    { surface: { "*": { radius: "lg" } } },
    { surface: { "*": { padX: "2" } } },
    { button: { "*": { border: "thin" } } },
    { card: { "*": { cardShadow: "soft" } } },
  ]) {
    assert.throws(() => compiledWith(components), { name: "DesignError" });
  }
  for (const [key, values] of /** @type {const} */ ([
    ["border", SETTING_CHOICES.border],
    ["cardShadow", SETTING_CHOICES.cardShadow],
    ["controlShadow", SETTING_CHOICES.controlShadow],
  ])) {
    for (const value of values) {
      assert.doesNotThrow(
        () => compiledWith({ surface: { "*": { [key]: value } } }),
        `${key} ${value}`,
      );
    }
  }
  for (const value of SETTING_CHOICES.corners) {
    assert.doesNotThrow(
      () => compiledWith({ iconWell: { "*": { corners: value } } }),
      `corners ${value}`,
    );
  }
  const result = compiledWith({
    iconWell: { "*": { corners: "circle" } },
    surface: {
      "*": { border: "none", cardShadow: "glow", controlShadow: "hard" },
    },
  });
  assert.deepEqual(result.ui, {});
  assert.equal(result.componentsCss, "");
  assert.doesNotMatch(
    result.css,
    /@layer utilities|dms-atom--(icon-well|surface)|data-dms-atom~="(icon-well|surface)"/u,
  );
});

await test("the closed list names the icon well with its corners and the surface with its border and two shadows, and the DMS default has a variable set for every value of every choice, each declaring the same variables, with the first value of each list today's look; a value that lacks a variable, so the choice leaves the other value's behind, fails it", () => {
  const { iconWell, surface } = dms.choiceFormulas;
  assert.deepEqual(COMPONENT_ATOMS.get("iconWell")?.keys, ["corners"]);
  assert.deepEqual(COMPONENT_ATOMS.get("surface")?.keys, [
    "border",
    "cardShadow",
    "controlShadow",
  ]);
  assert.equal(COMPONENT_ATOMS.get("iconWell")?.ui, "icon-well");
  assert.equal(COMPONENT_ATOMS.get("surface")?.ui, "surface");
  assert.equal(COMPONENT_ATOMS.get("iconWell")?.scoped, false);
  assert.equal(COMPONENT_ATOMS.get("surface")?.scoped, false);
  assert.deepEqual(SETTING_CHOICES.corners, ["rounded", "circle", "square"]);
  assert.deepEqual(SETTING_CHOICES.border, ["thin", "thick", "none"]);
  assert.deepEqual(SETTING_CHOICES.cardShadow, [
    "soft",
    "none",
    "hard",
    "diffuse",
    "glow",
  ]);
  assert.deepEqual(SETTING_CHOICES.controlShadow, SETTING_CHOICES.cardShadow);
  for (const [key, table] of /** @type {const} */ ([
    ["corners", iconWell.corners],
    ["border", surface.border],
    ["cardShadow", surface.cardShadow],
    ["controlShadow", surface.controlShadow],
  ])) {
    assert.deepEqual(Object.keys(table), [...SETTING_CHOICES[key]]);
    const [first, ...rest] = Object.values(table).map((variables) =>
      Object.keys(variables).sort(),
    );
    for (const names of rest) assert.deepEqual(names, first, key);
  }
});

await test("compileDesign without the DMS layer declares none of the new variables, with the settings or without; a compiler that adds the choice variables itself fails it", () => {
  const bare = compileDesign([
    (() => {
      const source = designOf({
        "theme.json": {
          components: {
            iconWell: { "*": { corners: "square" } },
            surface: { "*": { cardShadow: "hard", border: "none" } },
          },
        },
      });
      if (source === undefined) throw new Error("the design has no theme.json");
      return source;
    })(),
  ]);
  assert.doesNotMatch(
    bare.css,
    /--dms-(icon-well|card-|control-shadow|shadow-(hard|diffuse|glow))/u,
  );
  for (const values of [bare.resolved.light, bare.resolved.dark]) {
    assert.deepEqual(
      Object.keys(values).filter((name) =>
        /^--dms-(icon-well|card-|control-shadow|shadow-(hard|diffuse|glow))/u.test(
          name,
        ),
      ),
      [],
    );
  }
});
