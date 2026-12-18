import assert from "node:assert/strict";
import test from "node:test";
import {
  compileDesign,
  exportDtcg,
  importDtcg,
  importFigma,
  importTokensStudio,
  renderDesignMarkdown,
  resolveDesign,
  TOKEN_TYPES,
} from "../dist/index.js";
import {
  blockOf,
  designOf,
  issuesOf,
  number,
  srgb,
  tokensDesign,
} from "./helpers/designs.mjs";

const LIGHT = { theme: "light", contrast: "normal" };

/** @param {string} hex */
const colorToken = (hex) => ({ $type: "color", $value: srgb(hex) });

/**
 * @param {Record<string, unknown>} tokens
 * @param {string} path
 */
const cssOf = (tokens, path) => {
  const resolved = resolveDesign([tokensDesign({ base: tokens })], LIGHT);
  return resolved.get(path)?.css;
};

/**
 * @param {unknown} value
 * @param {Record<string, unknown>} [others]
 */
const issuesFor = (value, others = {}) =>
  issuesOf(() =>
    resolveDesign(
      [
        tokensDesign({
          base: { ...others, sheen: { $type: "gradient", $value: value } },
        }),
      ],
      LIGHT,
    ),
  ).map(({ path, message }) => `${path}: ${message}`);

/** @param {number} count */
const stops = (count) =>
  Array.from({ length: count }, (_, index) => ({
    color: srgb("#7c3aed"),
    position: index / Math.max(count - 1, 1),
  }));

await test("gradient is a token type, and typography still is not: a gradient token compiles where it used to be refused, a typography token still says it has no CSS form; a type list that keeps gradient out, or lets typography in, fails it", () => {
  assert.ok(TOKEN_TYPES.includes("gradient"));
  assert.ok(!TOKEN_TYPES.includes("typography"));
  assert.equal(
    cssOf({ sheen: { $type: "gradient", $value: stops(2) } }, "sheen"),
    "#7c3aed 0%, #7c3aed 100%",
  );
  const typography = issuesOf(() =>
    resolveDesign(
      [
        tokensDesign({
          base: { t: { $type: "typography", $value: { fontSize: "1px" } } },
        }),
      ],
      LIGHT,
    ),
  );
  assert.match(
    typography[0]?.message ?? "",
    /typography tokens have no CSS form/u,
  );
});

await test("a gradient compiles to its stop list only, each colour with its percent, joined by a comma and a space, with no shape around it; an emitter that wraps the stops in linear-gradient(), writes the position as a fraction, or drops the alpha fails it", () => {
  const css = cssOf(
    {
      sheen: {
        $type: "gradient",
        $value: [
          { color: srgb("#7c3aed"), position: 0 },
          { color: srgb("#f59e0b", 0.4), position: 1 },
        ],
      },
    },
    "sheen",
  );
  assert.equal(css, "#7c3aed 0%, rgb(245 158 11 / 0.4) 100%");
});

await test("a position is written as the shortest exact percent, the same bytes for the same value: 0.055 is 5.5%, 0.7 is 70%, 0.07 is 7% and 0.3 is 30%; a position times 100 in floating point, which gives 7.000000000000001, or a fixed number of decimals, fails it", () => {
  /** @type {[number, string][]} */
  const table = [
    [0, "0%"],
    [0.055, "5.5%"],
    [0.07, "7%"],
    [0.1, "10%"],
    [0.29, "29%"],
    [0.3, "30%"],
    [0.57, "57%"],
    [0.7, "70%"],
    [0.875, "87.5%"],
    [0.0001, "0.01%"],
    [1e-7, "0.00001%"],
    [1, "100%"],
  ];
  for (const [position, percent] of table) {
    assert.equal(
      cssOf(
        {
          sheen: {
            $type: "gradient",
            $value: [
              { color: srgb("#000000"), position: 0 },
              { color: srgb("#ffffff"), position },
            ],
          },
        },
        "sheen",
      ),
      `#000000 0%, #ffffff ${percent}`,
      String(position),
    );
  }
});

await test("a stop takes an alias for its colour and for its position, and a whole value takes an alias to another gradient; a resolver that leaves the alias text, or reads the position of a token that is not a number, fails it", () => {
  const tokens = {
    ink: colorToken("#102030"),
    middle: number(0.4),
    base: {
      $type: "gradient",
      $value: [
        { color: "{ink}", position: 0 },
        { color: srgb("#ffffff"), position: "{middle}" },
        { color: "{ink}", position: 1 },
      ],
    },
    again: { $type: "gradient", $value: "{base}" },
  };
  assert.equal(cssOf(tokens, "base"), "#102030 0%, #ffffff 40%, #102030 100%");
  assert.equal(cssOf(tokens, "again"), cssOf(tokens, "base"));
  const resolved = resolveDesign([tokensDesign({ base: tokens })], LIGHT);
  assert.equal(resolved.get("again")?.type, "gradient");
  assert.deepEqual(
    issuesFor(
      [
        { color: srgb("#000000"), position: "{ink}" },
        { color: srgb("#ffffff"), position: 1 },
      ],
      { ink: colorToken("#102030") },
    ),
    ["sheen: {ink} is a color token where a number is expected"],
  );
  assert.deepEqual(issuesFor("{ink}", { ink: colorToken("#102030") }), [
    "sheen: {ink} is a color token where a gradient is expected",
  ]);
});

await test("a gradient holds 2 to 8 stops, and the message names the bound; a schema with no bound, or one that lets 1 or 9 stops through, fails it", () => {
  assert.deepEqual(issuesFor(stops(1)), [
    "sheen.$value: a gradient has 2 to 8 stops",
  ]);
  assert.deepEqual(issuesFor([]), [
    "sheen.$value: a gradient has 2 to 8 stops",
  ]);
  assert.deepEqual(issuesFor(stops(9)), [
    "sheen.$value: a gradient has 2 to 8 stops",
  ]);
  assert.deepEqual(issuesFor(stops(30)), [
    "sheen.$value: a gradient has 2 to 8 stops",
  ]);
  assert.equal(
    cssOf({ sheen: { $type: "gradient", $value: stops(2) } }, "sheen")?.split(
      ", ",
    ).length,
    2,
  );
  assert.equal(
    cssOf({ sheen: { $type: "gradient", $value: stops(8) } }, "sheen")?.split(
      ", ",
    ).length,
    8,
  );
});

await test("a position outside 0 to 1 is refused where it is written and after an alias resolves it; a check on literals only lets an aliased 1.5 through", () => {
  assert.deepEqual(
    issuesFor([
      { color: srgb("#000000"), position: -0.1 },
      { color: srgb("#ffffff"), position: 1 },
    ]),
    [
      "sheen.$value.0.position: a gradient stop position is a number from 0 to 1",
    ],
  );
  assert.deepEqual(
    issuesFor([
      { color: srgb("#000000"), position: 0 },
      { color: srgb("#ffffff"), position: 1.01 },
    ]),
    [
      "sheen.$value.1.position: a gradient stop position is a number from 0 to 1",
    ],
  );
  assert.deepEqual(
    issuesFor(
      [
        { color: srgb("#000000"), position: 0 },
        { color: srgb("#ffffff"), position: "{far}" },
      ],
      { far: number(1.5) },
    ),
    [
      "sheen: stop 2 is at 1.5: a gradient stop position is a number from 0 to 1",
    ],
  );
});

await test("a stop whose position is smaller than the one before it is refused, with literals and with aliases; a check that sorts the stops, or reads the literals only, fails it", () => {
  assert.deepEqual(
    issuesFor([
      { color: srgb("#000000"), position: 0.6 },
      { color: srgb("#ffffff"), position: 0.2 },
    ]),
    [
      "sheen: stop 2 is at 0.2, before the 0.6 of the stop above it: a gradient's positions never decrease",
    ],
  );
  assert.deepEqual(
    issuesFor(
      [
        { color: srgb("#000000"), position: 0 },
        { color: srgb("#777777"), position: "{late}" },
        { color: srgb("#ffffff"), position: "{early}" },
      ],
      { late: number(0.9), early: number(0.1) },
    ),
    [
      "sheen: stop 3 is at 0.1, before the 0.9 of the stop above it: a gradient's positions never decrease",
    ],
  );
  assert.equal(
    cssOf(
      {
        sheen: {
          $type: "gradient",
          $value: [
            { color: srgb("#000000"), position: 0.5 },
            { color: srgb("#777777"), position: 0.5 },
            { color: srgb("#ffffff"), position: 0.5 },
          ],
        },
      },
      "sheen",
    ),
    "#000000 50%, #777777 50%, #ffffff 50%",
  );
});

await test("a stop with another key, a stop without its colour or position, and CSS gradient text are refused; a schema that is not strict, or one that takes a string, fails it", () => {
  assert.deepEqual(
    issuesFor([
      { color: srgb("#000000"), position: 0, size: "10px" },
      { color: srgb("#ffffff"), position: 1 },
    ]),
    ['sheen.$value.0: Unrecognized key: "size"'],
  );
  assert.equal(
    issuesFor([
      { color: srgb("#000000") },
      { color: srgb("#ffffff"), position: 1 },
    ]).length,
    1,
  );
  assert.equal(
    issuesFor([{ position: 0 }, { color: srgb("#ffffff"), position: 1 }])
      .length,
    1,
  );
  for (const text of [
    "linear-gradient(135deg, #7c3aed 0%, #f59e0b 100%)",
    "url(https://example.com/x.png)",
  ]) {
    const [issue] = issuesFor(text);
    assert.match(
      issue ?? "",
      /^sheen\.\$value: a gradient is an array of stops/u,
    );
  }
  assert.equal(issuesFor({ color: srgb("#000000"), position: 0 }).length, 1);
});

await test("a gradient round-trips through exportDtcg and importDtcg: the file comes back byte for byte and compiles to the same CSS and resolved values; an export that flattens the stops to text, or an import that drops the token, fails it", () => {
  const files = {
    "theme.json": { resolver: "design.resolver.json" },
    "design.resolver.json": {
      version: "2025.10",
      sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
      resolutionOrder: [{ $ref: "#/sets/base" }],
    },
    "base.tokens.json": {
      brand: {
        sheen: {
          $type: "gradient",
          $value: [
            { color: srgb("#7c3aed"), position: 0 },
            { color: srgb("#f59e0b", 0.4), position: 0.055 },
            { color: srgb("#ffffff"), position: 1 },
          ],
        },
      },
    },
  };
  const read = (/** @type {string} */ file) => {
    const entry = Object.entries(files).find(([name]) => name === file);
    return entry === undefined ? undefined : JSON.stringify(entry[1]);
  };
  const exported = exportDtcg(read);
  assert.ok(exported !== undefined);
  assert.match(exported, /"position": 0.055/u);
  const back = importDtcg(exported);
  assert.deepEqual(
    JSON.parse(back["base.tokens.json"] ?? "null"),
    files["base.tokens.json"],
  );
  const original = designOf(files);
  const restored = designOf(back);
  assert.ok(original !== undefined && restored !== undefined);
  const compiledOriginal = compileDesign([original]);
  assert.equal(compileDesign([restored]).css, compiledOriginal.css);
  assert.deepEqual(
    compileDesign([restored]).resolved,
    compiledOriginal.resolved,
  );
});

await test("the stylesheet and the resolved values carry the stop list, the resolved one with sRGB colours for targets that read no other syntax; a compiler that gives the resolved values the CSS colours, or no value for a gradient, fails it", () => {
  const sheen = {
    $type: "gradient",
    $extensions: { "com.antelopejs.dms": { public: true } },
    $value: [
      {
        color: { colorSpace: "oklch", components: [0.6, 0.2, 290] },
        position: 0,
      },
      { color: srgb("#f59e0b", 0.4), position: 0.7 },
    ],
  };
  const compiled = compileDesign([
    tokensDesign({ base: { brand: { sheen } } }),
  ]);
  const css = blockOf(compiled.css, ":root, :host").get("--brand-sheen");
  assert.equal(css, "oklch(0.6 0.2 290) 0%, rgb(245 158 11 / 0.4) 70%");
  for (const values of [compiled.resolved.light, compiled.resolved.dark]) {
    assert.match(
      values["--brand-sheen"] ?? "",
      /^#[0-9a-f]{6} 0%, rgba\(245, 158, 11, 0\.4\) 70%$/u,
    );
  }
  assert.deepEqual(
    compiled.publicVariables.map(({ name, type }) => [name, type]),
    [["--brand-sheen", "gradient"]],
  );
  assert.match(renderDesignMarkdown(compiled), /`--brand-sheen`/u);
});

await test("a gradient in a Figma or Tokens Studio import stays a leftover that says an import does not read stops, not that the type is unknown or a composite the DMS splits; a reason copied from another type, or an import that crashes on the type, fails it", () => {
  const tree = {
    brand: {
      sheen: {
        $type: "gradient",
        $value: [
          { color: srgb("#7c3aed"), position: 0 },
          { color: srgb("#f59e0b"), position: 1 },
        ],
      },
    },
  };
  const figma = importFigma([
    { name: "tokens.json", text: JSON.stringify(tree) },
  ]);
  const studio = importTokensStudio(JSON.stringify(tree));
  for (const proposal of [figma, studio]) {
    assert.deepEqual(proposal.rows, []);
    assert.equal(proposal.leftovers.length, 1);
    assert.match(
      proposal.leftovers[0]?.reason ?? "",
      /gradient.*an import does not read stops, so write a gradient token by hand/u,
    );
  }
});
