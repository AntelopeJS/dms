import assert from "node:assert/strict";
import test from "node:test";
import {
  COMPONENT_ATOMS,
  compileDesign,
  dmsDefaultDesign,
  SETTING_CHOICES,
  SETTING_STEPS,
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

const GRADIENT =
  "linear-gradient(to left, transparent, color-mix(in srgb, var(--ui-bg) 40%, transparent))";

const HATCH =
  "repeating-linear-gradient(-45deg, transparent 0 2px, var(--ui-bg) 2px 4px)";

const BAR_RADIUS = {
  default: "4px",
  none: "0",
  xs: "var(--radius-xs)",
  sm: "var(--radius-sm)",
  md: "var(--radius-md)",
  lg: "var(--radius-lg)",
  xl: "var(--radius-xl)",
  "2xl": "calc(var(--ui-radius) * 4)",
  full: "calc(infinity * 1px)",
};

const FILL_VARIABLES = [
  "--dms-chart-series-fill",
  "--dms-chart-outline-width",
  "--dms-chart-fill-image",
  "--dms-chart-secondary-fill-image",
];

const FILL_TABLE = {
  flat: ["flat", "0px", "none", "none"],
  gradient: ["gradient", "0px", GRADIENT, GRADIENT],
  outlined: ["outlined", "var(--border-width-thin)", "none", "none"],
  hatched: ["hatched", "0px", "none", HATCH],
};

const LINE_VARIABLES = [
  "--dms-chart-line-width",
  "--dms-chart-comparison-line-width",
  "--dms-chart-sparkline-width",
];

const LINE_TABLE = {
  regular: ["2.5px", "1.75px", "2px"],
  thin: ["1.5px", "1px", "1.5px"],
  thick: ["3.5px", "2.5px", "3px"],
};

const DONUT_TABLE = { regular: "24", thin: "14", thick: "40" };

const CHOICE_VARIABLES = [
  "--dms-chart-bar-radius",
  "--dms-chart-marker-radius",
  "--dms-chart-marker-shape",
  "--dms-chart-grid-style",
  ...FILL_VARIABLES,
  "--dms-chart-donut-thickness",
  ...LINE_VARIABLES,
  "--dms-chart-font",
];

/** @param {Record<string, unknown>} files */
const sourceOf = (files) => {
  const source = designOf(files);
  if (source === undefined) throw new Error("the design has no theme.json");
  return source;
};

/**
 * The declarations of the light block, by variable.
 * @param {import("../dist/index.js").CompiledDesign} result
 */
const lightOf = ({ css }) => blockOf(css, ":root");

/**
 * The chart's variables a setting compiles to, as the stylesheet writes them.
 * @param {string} key
 * @param {string} value
 * @param {readonly string[]} names
 * @returns {string[]}
 */
const chosen = (key, value, names) => {
  const light = lightOf(compiledWith({ chart: { "*": { [key]: value } } }));
  return names.map((name) => light.get(name) ?? "");
};

await test("the default compile gives today's look: a bar corner of 4 px, the square legend marker, solid grid, flat series, a ring of 24 percent, the strokes of 2.5, 1.75 and 2 px and the label font, in light and in dark; a default that picks another choice, or one that writes no variable, fails it", () => {
  const light = lightOf(compiled);
  assert.deepEqual(
    CHOICE_VARIABLES.map((name) => light.get(name)),
    [
      BAR_RADIUS.default,
      "var(--radius-xs)",
      "square",
      "solid",
      ...FILL_TABLE.flat,
      "24",
      ...LINE_TABLE.regular,
      "var(--font-label)",
    ],
  );
  assert.deepEqual(
    CHOICE_VARIABLES.map((name) => blockOf(compiled.css, ".dark").get(name)),
    CHOICE_VARIABLES.map((name) => light.get(name)),
  );
  for (const [name, values] of valueSets(compiled)) {
    assert.equal(values["--dms-chart-bar-radius"], "4px", name);
    assert.equal(values["--dms-chart-font"], values["--font-label"], name);
    for (const variable of CHOICE_VARIABLES) {
      assert.ok(values[variable] !== undefined, `${variable} ${name}`);
      assert.doesNotMatch(
        values[variable] ?? "",
        /var\(/u,
        `${variable} ${name}`,
      );
    }
  }
});

await test("a chart setting that names the first value compiles the CSS of no setting at all; a compiler that writes a variable only for a setting that is present fails it", () => {
  const first = {
    chart: {
      "*": {
        barRadius: "default",
        legendMarker: "square",
        grid: "solid",
        seriesFill: "flat",
        donutThickness: "regular",
        lineWidth: "regular",
        labelFont: "label",
      },
    },
  };
  assert.equal(compiledWith(first).css, compiled.css);
});

await test("the chart's variables are declared in the light and the dark blocks, not in the base block, so a .dark set on a part of the page resolves them again from that part's colours", () => {
  const base = blockOf(compiled.css, ":root, :host");
  const dark = blockOf(compiled.css, ".dark");
  for (const variable of CHOICE_VARIABLES) {
    assert.equal(base.has(variable), false, `${variable} in base`);
    assert.ok(dark.has(variable), `${variable} in dark`);
  }
});

await test("barRadius default is 4 px under a design with another radius unit, as the charts draw today in every design; a default that scales with ui.radius fails it", () => {
  const rounder = compiledWith(
    {},
    {
      ui: {
        radius: { $type: "dimension", $value: { value: 1.5, unit: "rem" } },
      },
    },
  );
  for (const [name, values] of valueSets(rounder)) {
    assert.equal(values["--ui-radius"], "1.5rem", name);
    assert.equal(values["--dms-chart-bar-radius"], "4px", name);
  }
});

await test("barRadius gives the value of each step of the radius scale and, for default, 4 px; a table that reads the step's own radius for default, or maps 2xl or full to a variable no source declares, fails it", () => {
  assert.deepEqual(SETTING_CHOICES.barRadius, [
    "default",
    ...SETTING_STEPS.radius,
  ]);
  for (const [step, value] of Object.entries(BAR_RADIUS)) {
    assert.deepEqual(
      chosen("barRadius", step, ["--dms-chart-bar-radius"]),
      [value],
      step,
    );
  }
  const full = compiledWith({ chart: { "*": { barRadius: "full" } } });
  const none = compiledWith({ chart: { "*": { barRadius: "none" } } });
  const md = compiledWith({ chart: { "*": { barRadius: "md" } } });
  for (const [name, values] of valueSets(full)) {
    assert.equal(
      values["--dms-chart-bar-radius"],
      "calc(infinity * 1px)",
      name,
    );
  }
  assert.equal(none.resolved.light["--dms-chart-bar-radius"], "0");
  assert.equal(
    md.resolved.light["--dms-chart-bar-radius"],
    md.resolved.light["--radius-md"],
  );
});

await test("legendMarker square keeps the radius-xs corner and circle gives the pill, which the legend swatch and the tooltip marker read, and each names its shape, which Apex draws its legend key in; a circle that leaves the square's corner, or one that leaves the shape square, fails it", () => {
  assert.deepEqual(
    chosen("legendMarker", "square", [
      "--dms-chart-marker-radius",
      "--dms-chart-marker-shape",
    ]),
    ["var(--radius-xs)", "square"],
  );
  assert.deepEqual(
    chosen("legendMarker", "circle", [
      "--dms-chart-marker-radius",
      "--dms-chart-marker-shape",
    ]),
    ["calc(infinity * 1px)", "circle"],
  );
  const circle = compiledWith({ chart: { "*": { legendMarker: "circle" } } });
  for (const [name, values] of valueSets(circle)) {
    assert.equal(
      values["--dms-chart-marker-radius"],
      "calc(infinity * 1px)",
      name,
    );
    assert.equal(values["--dms-chart-marker-shape"], "circle", name);
  }
});

await test("grid gives its keyword as the grid style and leaves the grid colour alone; a table that reuses the grid colour's name for the style fails it", () => {
  for (const value of SETTING_CHOICES.grid) {
    assert.deepEqual(chosen("grid", value, ["--dms-chart-grid-style"]), [
      value,
    ]);
  }
  const none = compiledWith({ chart: { "*": { grid: "none" } } });
  assert.equal(
    none.resolved.light["--dms-chart-grid"],
    compiled.resolved.light["--dms-chart-grid"],
  );
  assert.match(
    none.resolved.light["--dms-chart-grid"] ?? "",
    /^#[0-9a-f]{6}$/u,
  );
});

await test("seriesFill gives the keyword, the outline width and the images of the first and of the later series: gradient fades both, hatched stripes only the later ones, outlined draws a border width and no image; a table that stripes the first series or leaves the outline on for flat fails it", () => {
  for (const [value, expected] of Object.entries(FILL_TABLE)) {
    assert.deepEqual(
      chosen("seriesFill", value, FILL_VARIABLES),
      expected,
      value,
    );
  }
  const hatched = compiledWith({ chart: { "*": { seriesFill: "hatched" } } });
  const outlined = compiledWith({ chart: { "*": { seriesFill: "outlined" } } });
  const gradient = compiledWith({ chart: { "*": { seriesFill: "gradient" } } });
  assert.equal(hatched.resolved.light["--dms-chart-fill-image"], "none");
  assert.equal(
    hatched.resolved.light["--dms-chart-secondary-fill-image"],
    "repeating-linear-gradient(-45deg, transparent 0 2px, #ffffff 2px 4px)",
  );
  assert.equal(
    hatched.resolved.dark["--dms-chart-secondary-fill-image"],
    `repeating-linear-gradient(-45deg, transparent 0 2px, ${hatched.resolved.dark["--ui-bg"]} 2px 4px)`,
  );
  assert.equal(outlined.resolved.light["--dms-chart-outline-width"], "1px");
  assert.equal(
    gradient.resolved.light["--dms-chart-fill-image"],
    gradient.resolved.light["--dms-chart-secondary-fill-image"],
  );
  assert.doesNotMatch(
    gradient.resolved.light["--dms-chart-fill-image"] ?? "",
    /var\(/u,
  );
});

await test("donutThickness gives the percent of the radius as a unitless number; a table that writes a length, or swaps thin and thick, fails it", () => {
  for (const [value, thickness] of Object.entries(DONUT_TABLE)) {
    assert.deepEqual(
      chosen("donutThickness", value, ["--dms-chart-donut-thickness"]),
      [thickness],
      value,
    );
  }
  for (const [name, values] of valueSets(
    compiledWith({ chart: { "*": { donutThickness: "thick" } } }),
  )) {
    assert.equal(values["--dms-chart-donut-thickness"], "40", name);
  }
});

await test("lineWidth gives the line, the comparison line and the sparkline widths in px of each value; a table that moves one of the three, or gives the sparkline the line's width, fails it", () => {
  for (const [value, widths] of Object.entries(LINE_TABLE)) {
    assert.deepEqual(chosen("lineWidth", value, LINE_VARIABLES), widths, value);
  }
  const thin = compiledWith({ chart: { "*": { lineWidth: "thin" } } });
  for (const [name, values] of valueSets(thin)) {
    assert.deepEqual(
      LINE_VARIABLES.map((variable) => values[variable]),
      LINE_TABLE.thin,
      name,
    );
  }
});

await test("labelFont label reads the label font and data the data font, resolved to each stack; a data choice that keeps the label font, or a label choice that reads the data font, fails it", () => {
  assert.deepEqual(chosen("labelFont", "label", ["--dms-chart-font"]), [
    "var(--font-label)",
  ]);
  assert.deepEqual(chosen("labelFont", "data", ["--dms-chart-font"]), [
    "var(--font-data)",
  ]);
  const data = compiledWith({ chart: { "*": { labelFont: "data" } } });
  for (const [name, values] of valueSets(data)) {
    assert.equal(values["--dms-chart-font"], values["--font-data"], name);
    assert.notEqual(values["--dms-chart-font"], values["--font-label"], name);
  }
});

await test("the choices are independent: a setting changes only its own variables; a table whose values write another choice's variable fails it", () => {
  const base = lightOf(compiled);
  /** @type {[string, string, string[]][]} */
  const settings = [
    ["barRadius", "full", ["--dms-chart-bar-radius"]],
    [
      "legendMarker",
      "circle",
      ["--dms-chart-marker-radius", "--dms-chart-marker-shape"],
    ],
    ["grid", "dashed", ["--dms-chart-grid-style"]],
    [
      "seriesFill",
      "hatched",
      ["--dms-chart-series-fill", "--dms-chart-secondary-fill-image"],
    ],
    ["donutThickness", "thick", ["--dms-chart-donut-thickness"]],
    ["lineWidth", "thick", [...LINE_VARIABLES]],
    ["labelFont", "data", ["--dms-chart-font"]],
  ];
  for (const [key, value, owned] of settings) {
    const light = lightOf(compiledWith({ chart: { "*": { [key]: value } } }));
    const changed = CHOICE_VARIABLES.filter(
      (name) => light.get(name) !== base.get(name),
    );
    assert.deepEqual(changed.sort(), owned.sort(), key);
  }
});

await test("a token of a chart variable wins over the choice, in the CSS and the resolved values, and leaves the choice's other variables alone; a compiler that writes the formula after the token, or drops the whole choice for one pinned variable, fails it", () => {
  const result = compiledWith(
    { chart: { "*": { lineWidth: "thick", barRadius: "xl" } } },
    {
      dms: {
        chart: {
          "bar-radius": {
            $type: "dimension",
            $value: { value: 0.25, unit: "rem" },
          },
        },
      },
    },
  );
  const light = lightOf(result);
  assert.equal(light.get("--dms-chart-bar-radius"), "0.25rem");
  assert.equal(light.get("--dms-chart-line-width"), "3.5px");
  for (const [name, values] of valueSets(result)) {
    assert.equal(values["--dms-chart-bar-radius"], "0.25rem", name);
    assert.equal(values["--dms-chart-sparkline-width"], "3px", name);
  }
});

await test("chart is an atom of the closed list tuned as a whole: an unknown value, a scope other than *, a stepped setting or another atom's setting is refused with the reason, and a valid choice adds no rule, no ui config and no surface rule; a schema that takes any string, a role scope or a padding on the chart fails it", () => {
  const messages = (/** @type {Record<string, unknown>} */ components) =>
    issuesOf(() => compiledWith(components)).map(({ message }) => message);
  for (const [key, values] of Object.entries({
    barRadius: "default, none, xs, sm, md, lg, xl, 2xl, full",
    legendMarker: "square, circle",
    grid: "solid, dashed, none",
    seriesFill: "flat, gradient, outlined, hatched",
    donutThickness: "regular, thin, thick",
    lineWidth: "regular, thin, thick",
    labelFont: "label, data",
  })) {
    assert.ok(
      messages({ chart: { "*": { [key]: "ghost" } } }).includes(
        `must be one of ${values}`,
      ),
      key,
    );
  }
  for (const components of [
    { chart: { primary: { grid: "none" } } },
    { chart: { "primary-solid": { grid: "none" } } },
  ]) {
    assert.deepEqual(messages(components), [
      "this atom is tuned as a whole: its only scope is *",
    ]);
  }
  for (const components of [
    { chart: { "*": { radius: "lg" } } },
    { chart: { "*": { padX: "2" } } },
    { chart: { "*": { fill: "soft" } } },
    { chart: { "*": { layout: "flush" } } },
    { chart: { "*": { active: "solid" } } },
    { sidebar: { "*": { grid: "none" } } },
    { button: { "*": { barRadius: "full" } } },
  ]) {
    assert.throws(() => compiledWith(components), { name: "DesignError" });
  }
  const result = compiledWith({
    chart: {
      "*": { barRadius: "full", grid: "none", seriesFill: "hatched" },
    },
  });
  assert.deepEqual(result.ui, {});
  assert.equal(result.componentsCss, "");
  assert.doesNotMatch(
    result.css,
    /@layer utilities|dms-atom--chart|data-dms-atom~="chart"/u,
  );
});

await test("the closed list names the chart before the canvas, with its seven keys, tuned as a whole, and the DMS default has a variable set for every value of every key, each declaring the same variables; a value that lacks a variable, so the choice leaves the other value's behind, fails it", () => {
  const { chart } = dms.choiceFormulas;
  const atom = COMPONENT_ATOMS.get("chart");
  assert.deepEqual(atom?.keys, [
    "barRadius",
    "legendMarker",
    "grid",
    "seriesFill",
    "donutThickness",
    "lineWidth",
    "labelFont",
  ]);
  assert.equal(atom?.scoped, false);
  assert.deepEqual(atom?.fills, []);
  assert.deepEqual([...COMPONENT_ATOMS.keys()].slice(-2), ["chart", "canvas"]);
  assert.deepEqual(Object.keys(chart), atom?.keys);
  for (const [key, table] of /** @type {const} */ ([
    ["barRadius", chart.barRadius],
    ["legendMarker", chart.legendMarker],
    ["grid", chart.grid],
    ["seriesFill", chart.seriesFill],
    ["donutThickness", chart.donutThickness],
    ["lineWidth", chart.lineWidth],
    ["labelFont", chart.labelFont],
  ])) {
    assert.deepEqual(Object.keys(table), [...SETTING_CHOICES[key]], key);
    const [first, ...rest] = Object.values(table).map((variables) =>
      Object.keys(variables).sort(),
    );
    for (const names of rest) assert.deepEqual(names, first, key);
  }
  assert.deepEqual(
    [
      chart.barRadius,
      chart.legendMarker,
      chart.grid,
      chart.seriesFill,
      chart.donutThickness,
      chart.lineWidth,
      chart.labelFont,
    ]
      .flatMap((table) => Object.keys(Object.values(table)[0] ?? {}))
      .sort(),
    [...CHOICE_VARIABLES].sort(),
  );
});

await test("compileDesign without the DMS layer declares none of the chart variables, with the settings or without; a compiler that adds the choice variables itself fails it", () => {
  const bare = compileDesign([
    sourceOf({
      "theme.json": {
        components: { chart: { "*": { grid: "none", barRadius: "full" } } },
      },
    }),
  ]);
  assert.doesNotMatch(
    bare.css,
    /--dms-chart-(bar-radius|marker-radius|marker-shape|grid-style|series-fill)/u,
  );
  for (const values of [bare.resolved.light, bare.resolved.dark]) {
    assert.deepEqual(
      Object.keys(values).filter((name) => name.startsWith("--dms-chart")),
      [],
    );
  }
  assert.equal(bare.css, compileDesign([sourceOf({ "theme.json": {} })]).css);
});
