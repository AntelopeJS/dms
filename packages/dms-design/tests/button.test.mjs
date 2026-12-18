import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPONENT_ATOMS,
  compileDesign,
  dmsDefaultDesign,
  imageStopColours,
  SETTING_CHOICES,
} from "../dist/index.js";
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

const FLAT = "var(--dms-control-shadow-flat)";
const IMAGE = "linear-gradient(135deg, var(--dms-accent-gradient))";
const VEIL =
  "color-mix(in oklab, var(--color-on-media-overlay) 18%, transparent)";
const VEILED = `linear-gradient(${VEIL}, ${VEIL}), var(--dms-accent-fill-image)`;

const FILLS = {
  solid: ["none", "var(--dms-accent-fill-image)", FLAT],
  gradient: [IMAGE, VEILED, FLAT],
  glow: [IMAGE, VEILED, `${FLAT}, var(--dms-glow-accent)`],
};

const FILL_VARIABLES = [
  "--dms-accent-fill-image",
  "--dms-accent-fill-hover-image",
  "--dms-accent-fill-shadow",
];

/** @param {import("../dist/index.js").CompiledDesign} result */
const valueSets = ({ resolved, increasedContrast }) =>
  /** @type {const} */ ([
    ["light", resolved.light],
    ["dark", resolved.dark],
    ["light at increased contrast", increasedContrast.light],
    ["dark at increased contrast", increasedContrast.dark],
  ]);

await test("the default compile gives today's primary button: no image, none under the pointer and the flat control shadow, in the light and the dark blocks and the same as naming solid; a default that picks gradient, or that writes no variable, fails it", () => {
  for (const selector of [":root", ".dark"]) {
    const values = blockOf(compiled.css, selector);
    assert.deepEqual(
      FILL_VARIABLES.map((name) => values.get(name)),
      FILLS.solid,
      selector,
    );
  }
  assert.equal(
    compiledWith({ button: { "*": { primaryFill: "solid" } } }).css,
    compiled.css,
  );
  for (const [name, values] of valueSets(compiled)) {
    assert.equal(values["--dms-accent-fill-image"], "none", name);
    assert.equal(values["--dms-accent-fill-hover-image"], "none", name);
    assert.equal(
      values["--dms-accent-fill-shadow"],
      values["--dms-control-shadow-flat"],
      name,
    );
  }
});

await test("primaryFill gives the image and the whole shadow of each value: solid and gradient the flat control shadow, glow that shadow and the accent glow after it, so a brutalist button keeps its hard shadow and a glow adds to it; a table that writes the glow alone, or none for solid, fails it", () => {
  for (const [value, expected] of Object.entries(FILLS)) {
    const result = compiledWith({ button: { "*": { primaryFill: value } } });
    for (const selector of [":root", ".dark"]) {
      assert.deepEqual(
        FILL_VARIABLES.map((name) => blockOf(result.css, selector).get(name)),
        expected,
        `${value} ${selector}`,
      );
    }
  }
  for (const [name, values] of valueSets(
    compiledWith({ button: { "*": { primaryFill: "glow" } } }),
  )) {
    assert.doesNotMatch(
      values["--dms-accent-fill-image"] ?? "",
      /var\(/u,
      name,
    );
    const shadow = values["--dms-accent-fill-shadow"] ?? "";
    assert.doesNotMatch(shadow, /var\(/u, name);
    assert.ok(
      shadow.startsWith(values["--dms-control-shadow-flat"] ?? "?"),
      name,
    );
    assert.ok(
      shadow.endsWith(values["--dms-glow-accent"] ?? "?"),
      `${name}: ${shadow}`,
    );
  }
  const hard = compiledWith({
    button: { "*": { primaryFill: "glow" } },
    surface: { "*": { controlShadow: "hard" } },
  });
  for (const [name, values] of valueSets(hard)) {
    assert.ok(
      (values["--dms-accent-fill-shadow"] ?? "").startsWith(
        values["--dms-shadow-hard"] ?? "?",
      ),
      name,
    );
  }
});

await test("the hover image of a gradient or glow button is the gradient under a light white veil, a layer of one colour with the same alpha at both ends, and the hover image of solid is none; a table that gives solid a veil, or a veil that is not translucent white, fails it", () => {
  for (const value of ["gradient", "glow"]) {
    const result = compiledWith({ button: { "*": { primaryFill: value } } });
    for (const [name, values] of valueSets(result)) {
      const layers = imageStopColours(
        values["--dms-accent-fill-hover-image"] ?? "",
      );
      assert.equal(layers?.length, 2, `${value} ${name}`);
      const [veil = [], gradient = []] = layers ?? [];
      assert.equal(veil.length, 2, `${value} ${name}`);
      for (const stop of veil) {
        for (const channel of stop.rgb) {
          assert.ok(Math.abs(channel - 1) < 0.01, `${value} ${name}`);
        }
        assert.ok(stop.alpha > 0.1 && stop.alpha < 0.3, `${value} ${name}`);
      }
      assert.deepEqual(
        veil[0],
        veil[1],
        `${value} ${name}: one colour at both ends`,
      );
      assert.deepEqual(
        gradient,
        imageStopColours(values["--dms-accent-fill-image"] ?? "")?.[0],
        `${value} ${name}: the veil lies over the fill's own gradient`,
      );
    }
  }
});

await test("the accent gradient runs from the accent fill to the secondary 400, in the stylesheet and the resolved values of light and dark, and the gradient image draws it at 135 degrees; a formula that reads another step, or an image that draws the accent fill alone, fails it", () => {
  assert.equal(
    blockOf(compiled.css, ":root").get("--dms-accent-gradient"),
    "var(--dms-accent-fill) 0%, var(--ui-color-secondary-400) 100%",
  );
  const gradient = compiledWith({
    button: { "*": { primaryFill: "gradient" } },
  });
  for (const [name, values] of valueSets(gradient)) {
    const fill = values["--dms-accent-fill"];
    const end = values["--ui-color-secondary-400"];
    assert.equal(
      values["--dms-accent-fill-image"],
      `linear-gradient(135deg, ${fill} 0%, ${end} 100%)`,
      name,
    );
  }
});

await test("a gradient token of dms.accent-gradient pins the stops, in the CSS and the resolved values, and the image draws them; a compiler that writes the formula after the token fails it", () => {
  const result = compiledWith(
    { button: { "*": { primaryFill: "gradient" } } },
    {
      dms: {
        "accent-gradient": {
          $type: "gradient",
          $value: [
            { color: srgb("#7c3aed"), position: 0 },
            { color: srgb("#f59e0b"), position: 1 },
          ],
        },
      },
    },
  );
  assert.equal(
    blockOf(result.css, ":root").get("--dms-accent-gradient"),
    "#7c3aed 0%, #f59e0b 100%",
  );
  for (const [name, values] of valueSets(result)) {
    assert.equal(
      values["--dms-accent-fill-image"],
      "linear-gradient(135deg, #7c3aed 0%, #f59e0b 100%)",
      name,
    );
  }
});

await test("the accent gradient is in the contract the DMS gives agents and sketches, with a description that says CSS may wrap the stops and names no class, since the image variable is not public and a sketch's class on it is refused, and the image and shadow variables stay internal; a contract that leaves it out, or makes the image public, fails it", () => {
  const names = compiled.publicVariables.map(({ name }) => name);
  assert.ok(names.includes("--dms-accent-gradient"));
  assert.ok(!names.includes("--dms-accent-fill-image"));
  assert.ok(!names.includes("--dms-accent-fill-shadow"));
  const gradient = compiled.publicVariables.find(
    ({ name }) => name === "--dms-accent-gradient",
  );
  assert.doesNotMatch(gradient?.description ?? "", /--dms-accent-fill-image/u);
  assert.match(
    gradient?.description ?? "",
    /CSS you write can wrap the stops: linear-gradient\(135deg, var\(--dms-accent-gradient\)\)/u,
  );
});

await test("primaryFill is a default of the whole button: under a role or a variant it is refused with the reason, a value off the list names the list, and a valid value adds no rule, no ui config and no surface rule; a schema that takes it on a scope, or any string, fails it", () => {
  const messages = (/** @type {Record<string, unknown>} */ components) =>
    issuesOf(() => compiledWith(components)).map(({ message }) => message);
  assert.deepEqual(messages({ button: { primary: { primaryFill: "glow" } } }), [
    "the fill, the color role and the primary fill are defaults of the whole atom: set them under *",
  ]);
  assert.deepEqual(
    messages({ button: { "primary-solid": { primaryFill: "glow" } } }),
    [
      "the fill, the color role and the primary fill are defaults of the whole atom: set them under *",
    ],
  );
  assert.ok(
    messages({ button: { "*": { primaryFill: "neon" } } }).includes(
      "must be one of solid, gradient, glow",
    ),
  );
  assert.throws(
    () => compiledWith({ badge: { "*": { primaryFill: "glow" } } }),
    {
      name: "DesignError",
    },
  );
  const result = compiledWith({ button: { "*": { primaryFill: "glow" } } });
  assert.deepEqual(result.ui, {});
  assert.equal(result.componentsCss, "");
  assert.doesNotMatch(result.css, /@layer utilities/u);
});

await test("the button takes primaryFill after its fill and its color, and the DMS default has a variable set for every value, each declaring the same variables; a value that lacks one, so the choice leaves the other value's behind, fails it", () => {
  const atom = COMPONENT_ATOMS.get("button");
  assert.deepEqual(atom?.keys, [
    "padX",
    "padY",
    "text",
    "radius",
    "fill",
    "color",
    "primaryFill",
  ]);
  assert.deepEqual(SETTING_CHOICES.primaryFill, ["solid", "gradient", "glow"]);
  const { primaryFill } = dms.choiceFormulas.button;
  assert.deepEqual(Object.keys(primaryFill), [...SETTING_CHOICES.primaryFill]);
  for (const variables of Object.values(primaryFill)) {
    assert.deepEqual(Object.keys(variables).sort(), [...FILL_VARIABLES].sort());
  }
});

await test("compileDesign without the DMS layer declares none of the button's fill variables, with the setting or without; a compiler that adds the choice variables itself fails it", () => {
  const bare = compileDesign([
    tokensDesign({
      theme: { components: { button: { "*": { primaryFill: "glow" } } } },
    }),
  ]);
  assert.doesNotMatch(
    bare.css,
    /--dms-accent-(fill-image|fill-shadow|gradient)/u,
  );
});
