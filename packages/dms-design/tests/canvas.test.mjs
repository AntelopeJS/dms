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

/** The dark glow the dashboard drew before the canvas atom: the one value the default must still compile to. */
const TODAY_DARK_GLOW =
  "radial-gradient(900px 600px at 85% -10%, color-mix(in srgb, var(--ui-color-primary-400) 5.5%, transparent), transparent 70%)";

const LAYERS = {
  glow: "var(--dms-canvas-glow)",
  none: "none",
  wash: "linear-gradient(to bottom, var(--dms-canvas-gradient-1))",
  aurora:
    "radial-gradient(60% 60% at 0% 0%, var(--dms-canvas-gradient-1)), radial-gradient(60% 60% at 100% 100%, var(--dms-canvas-gradient-2))",
};

const CANVAS_VARIABLES = [
  "--dms-canvas-layer",
  "--dms-canvas-glow",
  "--dms-canvas-gradient-1",
  "--dms-canvas-gradient-2",
];

/** @param {import("../dist/index.js").CompiledDesign} result */
const valueSets = ({ resolved, increasedContrast }) =>
  /** @type {const} */ ([
    ["light", resolved.light],
    ["dark", resolved.dark],
    ["light at increased contrast", increasedContrast.light],
    ["dark at increased contrast", increasedContrast.dark],
  ]);

/**
 * @param {import("../dist/index.js").CompiledDesign} result
 * @param {string} selector
 */
const blockValues = (result, selector) => blockOf(result.css, selector);

/**
 * The gradient functions at the top level of an image: its layers.
 * @param {string} image
 */
const layersOf = (image) => image.match(/(?<![\w-])[\w-]*gradient\(/gu) ?? [];

const GRADIENT_TOKEN = (/** @type {string[]} */ hexes) => ({
  $type: "gradient",
  $value: hexes.map((hex, index) => ({
    color: srgb(hex),
    position: index / (hexes.length - 1),
  })),
});

await test("the default compile keeps today's canvas: the layer is the glow, none in light and, in dark, the glow of 5.5 percent of the primary 400 once the gradient variable is substituted into it; a glow that drifts from that text, or a default backdrop other than glow, fails it", () => {
  const light = blockValues(compiled, ":root");
  const dark = blockValues(compiled, ".dark");
  for (const values of [light, dark]) {
    assert.equal(values.get("--dms-canvas-layer"), LAYERS.glow);
  }
  assert.equal(light.get("--dms-canvas-glow"), "none");
  assert.equal(
    dark
      .get("--dms-canvas-glow")
      ?.replace(
        "var(--dms-canvas-gradient-1)",
        dark.get("--dms-canvas-gradient-1") ?? "",
      ),
    TODAY_DARK_GLOW,
  );
  const today = compileDesign([...dms.sources, tokensDesign({})], {
    ...dms,
    formulas: {
      ...dms.formulas,
      dark: { ...dms.formulas.dark, "--dms-canvas-glow": TODAY_DARK_GLOW },
    },
  });
  for (const [name, values] of valueSets(compiled)) {
    assert.equal(
      values["--dms-canvas-layer"],
      values["--dms-canvas-glow"],
      name,
    );
  }
  assert.equal(
    compiled.resolved.dark["--dms-canvas-layer"],
    today.resolved.dark["--dms-canvas-glow"],
  );
  assert.equal(compiled.resolved.light["--dms-canvas-layer"], "none");
});

await test("a backdrop of glow compiles the CSS of no setting at all; a compiler that writes a variable only for a setting that is present fails it", () => {
  assert.equal(
    compiledWith({ canvas: { "*": { backdrop: "glow" } } }).css,
    compiled.css,
  );
});

await test("each backdrop gives its layer in the light and the dark blocks, of at most two gradients, with no var() left in its resolved value; a table that writes a third layer, or a layer in the base block, fails it", () => {
  for (const [value, layer] of Object.entries(LAYERS)) {
    const result = compiledWith({ canvas: { "*": { backdrop: value } } });
    for (const selector of [":root", ".dark"]) {
      assert.equal(
        blockValues(result, selector).get("--dms-canvas-layer"),
        layer,
        `${value} ${selector}`,
      );
    }
    assert.ok(layersOf(layer).length <= 2, value);
    for (const [name, values] of valueSets(result)) {
      assert.ok(values["--dms-canvas-layer"] !== undefined, `${value} ${name}`);
      assert.doesNotMatch(
        values["--dms-canvas-layer"] ?? "",
        /var\(/u,
        `${value} ${name}`,
      );
    }
    assert.equal(
      blockValues(result, ":root, :host").has("--dms-canvas-layer"),
      false,
      `${value} in base`,
    );
  }
});

await test("wash draws the first gradient under a vertical sweep and aurora the first and the second in two opposite corners; a wash that reads the second variable, or an aurora that draws one corner, fails it", () => {
  const wash = compiledWith({ canvas: { "*": { backdrop: "wash" } } });
  const aurora = compiledWith({ canvas: { "*": { backdrop: "aurora" } } });
  for (const [name, values] of valueSets(wash)) {
    assert.match(
      values["--dms-canvas-layer"] ?? "",
      /^linear-gradient\(to bottom, rgba\(\d+, \d+, \d+, 0\.0\d+\), transparent 70%\)$/u,
      name,
    );
  }
  for (const [name, values] of valueSets(aurora)) {
    const layer = values["--dms-canvas-layer"] ?? "";
    assert.ok(
      layer.startsWith("radial-gradient(60% 60% at 0% 0%, rgba("),
      name,
    );
    assert.ok(
      layer.includes("), radial-gradient(60% 60% at 100% 100%, rgba("),
      name,
    );
    assert.notEqual(
      layer.split("), radial-gradient(")[0]?.split("rgba(")[1],
      layer.split("), radial-gradient(")[1]?.split("rgba(")[1],
      name,
    );
  }
});

await test("the canvas variables of the default: light gradient 1 is 8 percent of the primary 500 and gradient 2 is 6 percent of the secondary 500, dark gradient 1 is 5.5 percent of the primary 400 and gradient 2 is 5.5 percent of the secondary 400, each fading to transparent at 70 percent; a formula that reads the wrong role or step fails it", () => {
  const light = blockValues(compiled, ":root");
  const dark = blockValues(compiled, ".dark");
  assert.equal(
    light.get("--dms-canvas-gradient-1"),
    "color-mix(in srgb, var(--ui-color-primary-500) 8%, transparent), transparent 70%",
  );
  assert.equal(
    light.get("--dms-canvas-gradient-2"),
    "color-mix(in srgb, var(--ui-color-secondary-500) 6%, transparent), transparent 70%",
  );
  assert.equal(
    dark.get("--dms-canvas-gradient-1"),
    "color-mix(in srgb, var(--ui-color-primary-400) 5.5%, transparent), transparent 70%",
  );
  assert.equal(
    dark.get("--dms-canvas-gradient-2"),
    "color-mix(in srgb, var(--ui-color-secondary-400) 5.5%, transparent), transparent 70%",
  );
});

await test("a gradient token of dms.canvas.gradient-1 or -2 pins the variable, in the CSS and the resolved values, and the choices read it; a compiler that writes the formula after the token, or leaves the glow on the formula, fails it", () => {
  const result = compiledWith(
    { canvas: { "*": { backdrop: "aurora" } } },
    {
      dms: {
        canvas: {
          "gradient-1": GRADIENT_TOKEN(["#7c3aed", "#ffffff"]),
          "gradient-2": GRADIENT_TOKEN(["#f59e0b", "#000000"]),
        },
      },
    },
  );
  for (const selector of [":root, :host", ":root", ".dark"]) {
    const values = blockValues(result, selector);
    assert.equal(
      values.get("--dms-canvas-gradient-1"),
      "#7c3aed 0%, #ffffff 100%",
      selector,
    );
    assert.equal(
      values.get("--dms-canvas-gradient-2"),
      "#f59e0b 0%, #000000 100%",
      selector,
    );
  }
  for (const [name, values] of valueSets(result)) {
    assert.equal(
      values["--dms-canvas-layer"],
      "radial-gradient(60% 60% at 0% 0%, #7c3aed 0%, #ffffff 100%), radial-gradient(60% 60% at 100% 100%, #f59e0b 0%, #000000 100%)",
      name,
    );
  }
  assert.equal(
    result.resolved.dark["--dms-canvas-glow"],
    "radial-gradient(900px 600px at 85% -10%, #7c3aed 0%, #ffffff 100%)",
  );
  const glow = compiledWith(
    {},
    {
      dms: { canvas: { "gradient-1": GRADIENT_TOKEN(["#7c3aed", "#ffffff"]) } },
    },
  );
  assert.equal(
    glow.resolved.dark["--dms-canvas-layer"],
    "radial-gradient(900px 600px at 85% -10%, #7c3aed 0%, #ffffff 100%)",
  );
  assert.equal(glow.resolved.light["--dms-canvas-layer"], "none");
});

await test("a backdrop changes only the canvas layer, and the gradient variables stay declared for a design that pins them; a table whose values write another variable, or drop a gradient variable when the glow is chosen, fails it", () => {
  const base = blockValues(compiled, ":root");
  for (const value of ["none", "wash", "aurora"]) {
    const light = blockValues(
      compiledWith({ canvas: { "*": { backdrop: value } } }),
      ":root",
    );
    const changed = [...light.keys()].filter(
      (name) => light.get(name) !== base.get(name),
    );
    assert.deepEqual(changed, ["--dms-canvas-layer"], value);
    for (const name of CANVAS_VARIABLES) assert.ok(light.has(name), name);
  }
});

await test("canvas is an atom of the closed list tuned as a whole: an unknown value, a scope other than *, a stepped setting or another atom's setting is refused with the reason, and a valid choice adds no rule, no ui config and no surface rule; a schema that takes any string, a role scope or a radius on the canvas fails it", () => {
  const messages = (/** @type {Record<string, unknown>} */ components) =>
    issuesOf(() => compiledWith(components)).map(({ message }) => message);
  assert.ok(
    messages({ canvas: { "*": { backdrop: "ghost" } } }).includes(
      "must be one of glow, none, wash, aurora",
    ),
  );
  for (const components of [
    { canvas: { primary: { backdrop: "none" } } },
    { canvas: { "primary-solid": { backdrop: "none" } } },
  ]) {
    assert.deepEqual(messages(components), [
      "this atom is tuned as a whole: its only scope is *",
    ]);
  }
  for (const components of [
    { canvas: { "*": { radius: "lg" } } },
    { canvas: { "*": { fill: "soft" } } },
    { canvas: { "*": { grid: "none" } } },
    { chart: { "*": { backdrop: "none" } } },
    { card: { "*": { backdrop: "none" } } },
  ]) {
    assert.throws(() => compiledWith(components), { name: "DesignError" });
  }
  const result = compiledWith({ canvas: { "*": { backdrop: "aurora" } } });
  assert.deepEqual(result.ui, {});
  assert.equal(result.componentsCss, "");
  assert.doesNotMatch(
    result.css,
    /@layer utilities|dms-atom--canvas|data-dms-atom~="canvas"/u,
  );
});

await test("the closed list names the canvas last, with its one key, tuned as a whole, and the DMS default has a variable set for every backdrop, each declaring the same variables; a value that lacks the layer variable fails it", () => {
  const atom = COMPONENT_ATOMS.get("canvas");
  assert.deepEqual(atom?.keys, ["backdrop"]);
  assert.equal(atom?.scoped, false);
  assert.deepEqual(atom?.fills, []);
  assert.deepEqual([...COMPONENT_ATOMS.keys()].at(-1), "canvas");
  assert.deepEqual(SETTING_CHOICES.backdrop, [
    "glow",
    "none",
    "wash",
    "aurora",
  ]);
  const { backdrop } = dms.choiceFormulas.canvas;
  assert.deepEqual(Object.keys(backdrop), [...SETTING_CHOICES.backdrop]);
  for (const variables of Object.values(backdrop)) {
    assert.deepEqual(Object.keys(variables), ["--dms-canvas-layer"]);
  }
});

await test("compileDesign without the DMS layer declares none of the canvas variables, with the setting or without; a compiler that adds the choice variables itself fails it", () => {
  const source = designOf({
    "theme.json": {
      components: { canvas: { "*": { backdrop: "aurora" } } },
    },
  });
  assert.ok(source !== undefined);
  const bare = compileDesign([source]);
  assert.doesNotMatch(bare.css, /--dms-canvas/u);
  for (const values of [bare.resolved.light, bare.resolved.dark]) {
    assert.deepEqual(
      Object.keys(values).filter((name) => name.startsWith("--dms-canvas")),
      [],
    );
  }
});
