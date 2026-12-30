import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { compileDesign, readDesign, VISION_MAX_LENGTH } from "../dist/index.js";
import {
  designOf,
  fixtureFolder,
  issuesOf,
  onDisk,
  sorted,
  tokensDesign,
} from "./helpers/designs.mjs";

const RESOLVER = {
  version: "2025.10",
  sets: { base: { sources: [{ $ref: "base.tokens.json" }] } },
  resolutionOrder: [{ $ref: "#/sets/base" }],
};

/** @param {object} base */
const tokenIssues = (base) => issuesOf(() => tokensDesign({ base }));

const SENTINEL = "PRIVATE-SENTINEL";

await test("the example design system reads whole: envelope, vision and every source the resolver lists; a reader that skips a source or a context fails it", () => {
  const design = readDesign(fixtureFolder("maison-ocre"));
  assert.ok(design !== undefined);
  assert.deepEqual(design.files, [
    "theme.json",
    "vision.md",
    "tokens/design.resolver.json",
    "tokens/palette.tokens.json",
    "tokens/base.tokens.json",
    "tokens/light.tokens.json",
    "tokens/dark.tokens.json",
    "tokens/contrast-increased.tokens.json",
  ]);
  assert.equal(design.envelope.brand?.name, "Maison Ocre");
  assert.deepEqual(design.envelope.roles, { primary: "terracotta" });
  assert.match(design.vision ?? "", /^Maison Ocre is a fictional atelier/u);
  assert.deepEqual(
    design.layers.map(({ when, tokens }) => [
      when?.axis,
      when?.context,
      tokens.length,
    ]),
    [
      [undefined, undefined, 25],
      [undefined, undefined, 8],
      ["theme", "light", 8],
      ["theme", "dark", 8],
      ["contrast", "increased", 1],
    ],
  );
});

await test("a folder without theme.json holds no design system; a reader that throws on a project without design/ fails it", () => {
  assert.equal(readDesign(fixtureFolder("absent")), undefined);
  assert.equal(designOf({}), undefined);
});

await test("a file whose real path leaves the design folder is refused, whichever file the link stands for; a reader that follows links out of the folder fails it", (t) => {
  const root = onDisk(
    t,
    {
      "outside.txt": SENTINEL,
      "outside-theme.json": { brand: { name: SENTINEL } },
      "outside.resolver.json": { ...RESOLVER, description: SENTINEL },
      "outside.tokens.json": {
        leak: { $type: "number", $value: 1, $description: SENTINEL },
      },
      "shared/palette.tokens.json": {
        leak: { $type: "number", $value: 2, $description: SENTINEL },
      },
      "vision/theme.json": { vision: "vision.md" },
      "resolver/theme.json": { resolver: "design.resolver.json" },
      "tokens/theme.json": { resolver: "design.resolver.json" },
      "tokens/design.resolver.json": {
        ...RESOLVER,
        sets: {
          base: {
            sources: [
              { $ref: "base.tokens.json" },
              { $ref: "shared/palette.tokens.json" },
            ],
          },
        },
      },
    },
    {
      "theme/theme.json": "../outside-theme.json",
      "vision/vision.md": "../outside.txt",
      "resolver/design.resolver.json": "../outside.resolver.json",
      "tokens/base.tokens.json": "../outside.tokens.json",
      "tokens/shared": "../shared",
    },
  );
  /** @type {readonly [string, readonly string[]][]} */
  const refusals = [
    ["theme", ["theme.json"]],
    ["vision", ["vision.md"]],
    ["resolver", ["design.resolver.json"]],
    ["tokens", ["base.tokens.json", "shared/palette.tokens.json"]],
  ];
  for (const [folder, files] of refusals) {
    const issues = issuesOf(() => readDesign(join(root, folder)));
    assert.deepEqual(sorted(issues.map(({ file }) => file)), files);
    assert.doesNotMatch(JSON.stringify(issues), new RegExp(SENTINEL, "u"));
  }
});

await test("a link that stays inside the design folder is read, and so is a design folder reached through a link; a reader that refuses every link fails it", (t) => {
  const root = onDisk(
    t,
    {
      "design/theme.json": {
        vision: "vision.md",
        resolver: "design.resolver.json",
      },
      "design/notes/vision.md": "Inside",
      "design/design.resolver.json": RESOLVER,
      "design/tokens/base.tokens.json": {
        size: { $type: "number", $value: 1 },
      },
    },
    {
      "design/vision.md": "notes/vision.md",
      "design/base.tokens.json": "tokens/base.tokens.json",
      linked: "design",
    },
  );
  for (const folder of ["design", "linked"]) {
    const design = readDesign(join(root, folder));
    assert.equal(design?.vision, "Inside");
    assert.deepEqual(
      design?.layers.flatMap(({ tokens }) => tokens.map(({ path }) => path)),
      ["size"],
    );
  }
});

await test("a path that names a folder is refused as a problem of the design system; a reader that throws a file system error fails it", (t) => {
  const root = onDisk(
    t,
    {
      "theme.json": { vision: "notes", resolver: "design.resolver.json" },
      "notes/vision.md": "Inside",
      "design.resolver.json/base.tokens.json": {},
    },
    {},
  );
  assert.deepEqual(
    sorted(issuesOf(() => readDesign(root)).map(({ file }) => file)),
    ["design.resolver.json", "notes"],
  );
});

await test("theme.json that is invalid JSON or a folder is refused as an issue on theme.json", (t) => {
  const badJson = issuesOf(() => designOf({ "theme.json": "{bad" }));
  assert.equal(badJson.length, 1);
  assert.equal(badJson[0]?.file, "theme.json");
  assert.match(badJson[0]?.message ?? "", /JSON/u);
  const folder = onDisk(t, { "theme.json/nested.json": {} }, {});
  assert.deepEqual(
    issuesOf(() => readDesign(folder)),
    [{ file: "theme.json", message: "is not a file" }],
  );
});

await test("an envelope with only a name needs no resolver; a reader that demands token files fails it", () => {
  const design = designOf({ "theme.json": { brand: { name: "Bare" } } });
  assert.deepEqual(design?.layers, []);
  assert.deepEqual(design?.files, ["theme.json"]);
});

await test("theme.json refuses unknown fields, free roles, logos outside brand/, an SVG e-mail logo and paths that leave the folder or that a decoder would change, each at its path", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": {
        rols: {},
        roles: { primary: "brand", accent: "violet" },
        brand: {
          logo: {
            default: { light: "logo.svg" },
            collapsed: { light: "brand/%2e%2e/secret.png" },
            favicon: {
              light: "brand/..%2fsecret.png",
              dark: "brand/x\u0000.png",
            },
            email: { light: "brand/logo.svg" },
          },
        },
        vision: "../vision.md",
      },
    }),
  );
  const paths = sorted(issues.map(({ file, path }) => `${file} ${path}`));
  assert.deepEqual(paths, [
    "theme.json brand.logo.collapsed.light",
    "theme.json brand.logo.default.light",
    "theme.json brand.logo.email.light",
    "theme.json brand.logo.favicon.dark",
    "theme.json brand.logo.favicon.light",
    "theme.json roles.accent",
    "theme.json rols",
    "theme.json vision",
  ]);
});

await test("a vision longer than the bound is refused, so the agent context stays bounded; a reader that only reads it fails it", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": { vision: "vision.md" },
      "vision.md": "x".repeat(VISION_MAX_LENGTH + 1),
    }),
  );
  assert.deepEqual(
    issues.map(({ file }) => file),
    ["vision.md"],
  );
  assert.ok(
    designOf({
      "theme.json": { vision: "vision.md" },
      "vision.md": "x".repeat(VISION_MAX_LENGTH),
    }),
  );
});

await test("every problem of every file is reported at once; a reader that stops at the first file fails it", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json", vision: "missing.md" },
      "design.resolver.json": {
        ...RESOLVER,
        sets: {
          base: {
            sources: [
              { $ref: "base.tokens.json" },
              { $ref: "gone.tokens.json" },
            ],
          },
        },
      },
      "base.tokens.json": {
        size: { $type: "dimension", $value: { value: 1, unit: "em" } },
      },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ file }) => file)), [
    "base.tokens.json",
    "gone.tokens.json",
    "missing.md",
  ]);
});

await test("a token type without a CSS value is refused, so no token compiles to nothing; a reader that skips it fails it", () => {
  const issues = tokenIssues({
    heading: {
      $type: "typography",
      $value: {
        fontFamily: "Inter",
        fontSize: { value: 1, unit: "rem" },
        fontWeight: 600,
        letterSpacing: { value: 0, unit: "rem" },
        lineHeight: 1.2,
      },
    },
  });
  assert.deepEqual(
    issues.map(({ path }) => path),
    ["heading.$type"],
  );
  assert.match(issues[0]?.message ?? "", /typography tokens have no CSS form/u);
});

await test("a token without a type, a group extension, a name a CSS variable cannot hold and a token with children are refused at their paths", () => {
  const issues = tokenIssues({
    loose: { $value: { value: 1, unit: "px" } },
    space: {
      $extends: "{size}",
      sm: { $type: "dimension", $value: { value: 1, unit: "px" } },
    },
    "two words": { $type: "number", $value: 1 },
    parent: { $type: "number", $value: 1, child: { $value: 2 } },
  });
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "loose",
    "parent.child",
    "space.$extends",
    "two words",
  ]);
});

await test("a token that aliases through a JSON Pointer $ref, a property of the format this profile does not support, is refused as unsupported; a reader that calls $ref an unknown property fails it", () => {
  const issues = tokenIssues({
    size: { base: { $type: "number", $value: 4 } },
    gap: { $ref: "#/size/base/$value", $type: "number" },
  });
  assert.deepEqual(issues, [
    {
      file: "base.tokens.json",
      path: "gap.$ref",
      message:
        "JSON Pointer references are not supported: alias a whole token, such as {color.clay.800}",
    },
  ]);
});

await test("a value is checked against its type: units, color spaces, component ranges and a hex that disagrees with its components", () => {
  const issues = tokenIssues({
    size: { $type: "dimension", $value: { value: 1, unit: "em" } },
    hue: {
      $type: "color",
      $value: { colorSpace: "oklch", components: [1.5, 0.1, 360] },
    },
    clash: {
      $type: "color",
      $value: { colorSpace: "srgb", components: [1, 1, 1], hex: "#000000" },
    },
    curve: { $type: "cubicBezier", $value: [1.2, 0, 0.5, 1] },
    dash: { $type: "strokeStyle", $value: { dashArray: [], lineCap: "round" } },
  });
  assert.deepEqual(
    sorted([...new Set(issues.map(({ path }) => path?.split(".")[0]))]),
    ["clash", "curve", "dash", "hue", "size"],
  );
  assert.ok(
    issues.some(({ message }) =>
      message.includes(
        "#000000 does not match the components, which give #ffffff",
      ),
    ),
  );
});

await test("an inherited group type types the tokens under it, and an alias needs no type; a reader that requires $type on every token fails it", () => {
  const design = tokensDesign({
    base: {
      color: {
        $type: "color",
        white: { $value: { colorSpace: "srgb", components: [1, 1, 1] } },
      },
      surface: { $value: "{color.white}" },
    },
  });
  assert.deepEqual(
    design.layers[0]?.tokens.map(({ path, value }) => [
      path,
      value.kind,
      value.type,
    ]),
    [
      ["color.white", "literal", "color"],
      ["surface", "alias", undefined],
    ],
  );
});

await test("theme.json points each input role at one of the seven roles; a schema that takes a palette or a free name fails it", () => {
  const design = designOf({
    "theme.json": { inputRoles: { assistant: "secondary" } },
  });
  assert.deepEqual(design?.envelope.inputRoles, { assistant: "secondary" });
  const issues = issuesOf(() =>
    designOf({
      "theme.json": {
        inputRoles: { assistant: "violet", "Side Panel": "primary" },
      },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "inputRoles.Side Panel",
    "inputRoles.assistant",
  ]);
});

await test("theme.json keeps the colour each role was made from under the DMS extension, which changes nothing the design compiles to; a schema that refuses it, or a compile that reads it, fails it", () => {
  const brand = {
    color: {
      $type: "color",
      seed: Object.fromEntries(
        [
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
        ].map((step) => [
          step,
          { $value: { colorSpace: "srgb", components: [0.5, 0.2, 0.3] } },
        ]),
      ),
    },
  };
  const theme = { roles: { primary: "seed" } };
  const seeds = {
    primary: { color: "#E11D48" },
    neutral: { palette: "zinc", shades: { 100: "#f3f3f6" } },
  };
  const seeded = tokensDesign({
    base: brand,
    theme: {
      ...theme,
      $extensions: {
        "com.antelopejs.dms": { seeds },
        "org.example": { anything: [1, 2] },
      },
    },
  });
  assert.deepEqual(seeded.envelope.$extensions?.["com.antelopejs.dms"], {
    seeds,
  });
  assert.equal(
    compileDesign([seeded]).css,
    compileDesign([tokensDesign({ base: brand, theme })]).css,
  );
});

await test("a role seed is a colour as typed or a copied palette with its edited shades; a seed with both, an unknown role or a shade that is not #rrggbb is refused at its path", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": {
        $extensions: {
          "com.antelopejs.dms": {
            seeds: {
              primary: { color: "#E11D48", palette: "rose" },
              brand: { color: "#000" },
              neutral: { palette: "zinc", shades: { 100: "grey" } },
            },
          },
        },
      },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "$extensions.com.antelopejs.dms.seeds.brand",
    "$extensions.com.antelopejs.dms.seeds.neutral.shades.100",
    "$extensions.com.antelopejs.dms.seeds.primary.palette",
  ]);
});

await test("a token named __proto__ is read from a source written in the document as from a token file; a schema that copies the source drops it and fails it", () => {
  const tokens = '{"__proto__":{"$type":"number","$value":4}}';
  const pathsOf = (
    /** @type {string} */ sets,
    /** @type {string} */ modifiers,
    /** @type {string} */ order,
  ) =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": `{"version":"2025.10","sets":{${sets}},"modifiers":{${modifiers}},"resolutionOrder":[${order}]}`,
      "base.tokens.json": tokens,
    })?.layers.flatMap((layer) => layer.tokens.map(({ path }) => path));
  const inFile = pathsOf(
    '"base":{"sources":[{"$ref":"base.tokens.json"}]}',
    "",
    '{"$ref":"#/sets/base"}',
  );
  assert.deepEqual(inFile, ["__proto__"]);
  assert.deepEqual(
    pathsOf(`"base":{"sources":[${tokens}]}`, "", '{"$ref":"#/sets/base"}'),
    inFile,
  );
  assert.deepEqual(
    pathsOf(
      "",
      `"theme":{"contexts":{"light":[${tokens}],"dark":[]}}`,
      '{"$ref":"#/modifiers/theme"}',
    ),
    inFile,
  );
  assert.deepEqual(
    pathsOf("", "", `{"type":"set","name":"base","sources":[${tokens}]}`),
    inFile,
  );
});

await test("each source that is not an object is an issue at its place in the document, and a token file that is not one names the file alone; a reader that names the document for all of them shows one issue for two mistakes and fails it", () => {
  const issues = issuesOf(() =>
    designOf({
      "theme.json": { resolver: "design.resolver.json" },
      "design.resolver.json": {
        version: "2025.10",
        sets: { base: { sources: [4, [], { $ref: "base.tokens.json" }] } },
        resolutionOrder: [{ $ref: "#/sets/base" }],
      },
      "base.tokens.json": [],
    }),
  );
  const message = "must be a JSON object of tokens and groups";
  assert.deepEqual(issues, [
    { file: "design.resolver.json", path: "sets.base.sources.0", message },
    { file: "design.resolver.json", path: "sets.base.sources.1", message },
    { file: "base.tokens.json", message },
  ]);
});
