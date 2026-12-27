import assert from "node:assert/strict";
import test from "node:test";
import {
  applyImport,
  compileDesign,
  DesignError,
  dmsDefaultDesign,
  importTailwind,
  parseCssColor,
  resolveDesign,
  reviewImport,
} from "../dist/index.js";
import { lightnessOf } from "./helpers/oklab.mjs";
import {
  blockOf,
  designOf,
  fixtureText,
  issuesOf,
} from "./helpers/designs.mjs";

const TAILWIND = fixtureText("imports/tailwind/tailwind-4.3.5-theme.css");
const SHADCN = fixtureText("imports/tailwind/shadcn-neutral.css");

/** @param {Record<string, string>} files */
const designFrom = (files) => {
  const design = designOf(files);
  assert.ok(design !== undefined);
  return design;
};

/** @param {Record<string, string>} files */
const overDefault = (files) => {
  const dms = dmsDefaultDesign();
  return compileDesign([...dms.sources, designFrom(files)], dms);
};

/**
 * @param {Record<string, string>} files
 * @param {"light" | "dark"} theme
 * @param {string} path
 */
const cssAt = (files, theme, path) =>
  resolveDesign([designFrom(files)], { theme, contrast: "normal" }).get(path)
    ?.css;

await test("a Tailwind theme's palettes land on tier 1 under their own names, 26 palettes of 11 steps; an import that renames or drops a step fails it", () => {
  const proposal = importTailwind(TAILWIND);
  /** @type {Map<string, string[]>} */
  const palettes = new Map();
  for (const row of proposal.rows) {
    if (row.target?.kind !== "palette") continue;
    palettes.set(row.target.palette, [
      ...(palettes.get(row.target.palette) ?? []),
      row.target.step,
    ]);
  }
  assert.equal(palettes.size, 26);
  for (const [palette, steps] of palettes)
    assert.equal(steps.length, 11, palette);
  const files = applyImport(proposal);
  assert.equal(
    cssAt(files, "light", "color.red.500"),
    "oklch(0.637 0.237 25.331)",
  );
});

await test("the other theme variables keep their Tailwind names and values, so the utilities read them; an import that turns --text-xs--line-height into a group or loses the calc() result fails it", () => {
  const files = applyImport(importTailwind(TAILWIND));
  /** @param {string} path */
  const css = (path) => cssAt(files, "light", path);
  assert.equal(css("spacing"), "0.25rem");
  assert.equal(css("radius.md"), "0.375rem");
  assert.equal(css("font-weight.semibold"), "600");
  assert.equal(css("text.xs--line-height"), String(1 / 0.75));
  assert.equal(css("ease.in-out"), "cubic-bezier(0.4, 0, 0.2, 1)");
  assert.equal(
    css("shadow.sm"),
    "0px 1px 3px 0px rgb(0 0 0 / 0.1), 0px 1px 2px -1px rgb(0 0 0 / 0.1)",
  );
  assert.ok(
    css("font.sans")?.startsWith(
      '-apple-system, BlinkMacSystemFont, "Segoe UI"',
    ),
  );
});

await test("what cannot become a token is listed with its reason, and nothing is dropped silently: 423 values in rows or leftovers; an import that skips @keyframes or keeps an em unit fails it", () => {
  const proposal = importTailwind(TAILWIND);
  const values = proposal.rows.reduce(
    (count, row) => count + Object.keys(row.values).length,
    0,
  );
  assert.equal(values + proposal.leftovers.length, 423);
  const reasons = new Map(
    proposal.leftovers.map((leftover) => [leftover.source, leftover.kind]),
  );
  assert.equal(reasons.get("@keyframes spin"), "not-a-token");
  assert.equal(reasons.get("--animate-spin"), "not-a-token");
  assert.equal(reasons.get("--tracking-tight"), "unit");
  assert.equal(
    reasons.get("--container-prose") ?? reasons.get("--max-width-prose"),
    "unit",
  );
  assert.equal(reasons.get("--drop-shadow-md"), "invalid");
  assert.equal(reasons.get("--text-shadow-sm"), "invalid");
  assert.equal(reasons.get("--blur"), "invalid");
});

await test("shadcn's names map onto the DMS variables in light and dark, and its roles become palettes; an import that keeps shadcn's names or drops the dark values fails it", () => {
  const proposal = importTailwind(SHADCN);
  assert.equal(proposal.vocabulary, "shadcn");
  const files = applyImport(proposal);
  assert.equal(cssAt(files, "light", "ui.bg"), "oklch(1 0 0)");
  assert.equal(cssAt(files, "dark", "ui.bg"), "oklch(0.145 0 0)");
  assert.equal(cssAt(files, "light", "ui.text-muted"), "oklch(0.556 0 0)");
  assert.equal(cssAt(files, "light", "ui.border"), "oklch(0.922 0 0)");
  assert.deepEqual(JSON.parse(files["theme.json"] ?? "{}").roles, {
    primary: "primary",
    error: "error",
  });
});

await test("a role given one color gets a palette with the color on its nearest step, and the role's variable is that color in light while dark follows the palette through the DMS formula; an import that anchors the near-black primary on 500, keeps the formula's step 700 in light or forces the light color into dark fails it", () => {
  const files = applyImport(importTailwind(SHADCN));
  assert.equal(cssAt(files, "light", "color.primary.950"), "oklch(0.205 0 0)");
  assert.equal(
    JSON.parse(files["tokens/light.tokens.json"] ?? "{}").ui.primary.$value,
    "{color.primary.950}",
  );
  const { css, uiColors } = compileDesign([designFrom(files)], {
    formulas: {
      light: { "--ui-primary": "var(--ui-color-primary-700)" },
      dark: { "--ui-primary": "var(--ui-color-primary-400)" },
    },
  });
  assert.equal(uiColors.primary, "primary");
  assert.equal(blockOf(css, ":root").get("--ui-primary"), "oklch(0.205 0 0)");
  assert.equal(
    blockOf(css, ".dark").get("--ui-primary"),
    "var(--ui-color-primary-400)",
  );
});

await test("shadcn's secondary, a background of secondary buttons, is not proposed as a role; an import that makes it the secondary accent fails it", () => {
  const proposal = importTailwind(SHADCN);
  assert.equal(proposal.roles.secondary, undefined);
  const secondary = proposal.rows.find((row) => row.id === "--secondary");
  assert.equal(secondary?.target, undefined);
  assert.ok(secondary?.notes.some((note) => note.includes("background")));
});

await test("shadcn's --radius, its lg radius, becomes half as the Nuxt UI base unit; an import that copies 0.625rem and doubles every radius fails it", () => {
  const files = applyImport(importTailwind(SHADCN));
  assert.equal(cssAt(files, "light", "ui.radius"), "0.3125rem");
});

await test("utility bindings of @theme inline are listed as bindings, not imported as values; an import that turns --color-primary into an alias of --primary fails it", () => {
  const proposal = importTailwind(SHADCN);
  const binding = proposal.leftovers.find(
    (leftover) => leftover.source === "--color-primary",
  );
  assert.equal(binding?.kind, "binding");
  assert.ok(proposal.rows.every((row) => row.id !== "--color-primary"));
});

await test("text that is not CSS is refused with a DesignError; an import that returns an empty proposal fails it", () => {
  const issues = issuesOf(() => importTailwind("@theme { --a: 1"));
  assert.ok(issues[0]?.message.startsWith("is not CSS"));
  assert.ok(issuesOf(() => importTailwind("}")).length > 0);
  assert.throws(() => importTailwind(":root {"), DesignError);
});

await test("applying keeps the brand, vision and input roles of the current design and replaces its roles; an apply that drops the brand fails it", () => {
  const files = applyImport(importTailwind(SHADCN), {
    brand: { name: "Maison Ocre" },
    vision: "vision.md",
    roles: { secondary: "violet" },
    inputRoles: { assistant: "secondary" },
  });
  assert.deepEqual(JSON.parse(files["theme.json"] ?? "{}"), {
    brand: { name: "Maison Ocre" },
    vision: "vision.md",
    inputRoles: { assistant: "secondary" },
    resolver: "tokens/design.resolver.json",
    roles: { primary: "primary", error: "error" },
  });
});

await test("a mapping that makes a token also a group is refused with a DesignError naming the path; an apply that writes one of the two silently fails it", () => {
  /** @param {string} css */
  const literal = (css) => ({
    kind: "literal",
    value: { type: "dimension", value: { value: 4, unit: "px" } },
    css,
  });
  const issues = issuesOf(() =>
    applyImport({
      format: "tailwind",
      vocabulary: undefined,
      rows: [
        {
          id: "--a",
          type: "dimension",
          values: { base: literal("4px") },
          target: { kind: "token", path: "radius" },
          confidence: 1,
          notes: [],
        },
        {
          id: "--b",
          type: "dimension",
          values: { base: literal("4px") },
          target: { kind: "token", path: "radius.sm" },
          confidence: 1,
          notes: [],
        },
      ],
      roles: {},
      leftovers: [],
    }),
  );
  assert.deepEqual(
    issues.map((issue) => issue.path),
    ["radius"],
  );
});

await test("an applied import compiles as the dashboard compiles it, over the DMS default: a role on a palette only the dashboard declares applies, a role on a palette nobody declares is refused at roles.<role>; an apply that checks the import alone, or not at all, fails it", () => {
  const proposal = importTailwind(SHADCN);
  const files = applyImport({
    ...proposal,
    roles: {
      ...proposal.roles,
      secondary: { kind: "palette", palette: "violet", confidence: 1 },
    },
  });
  assert.equal(overDefault(files).uiColors.secondary, "violet");
  const issues = issuesOf(() =>
    applyImport({
      ...proposal,
      roles: {
        ...proposal.roles,
        secondary: { kind: "palette", palette: "nowhere", confidence: 1 },
      },
    }),
  );
  assert.deepEqual(
    issues.map((issue) => issue.path),
    ["roles.secondary"],
  );
});

await test("a role on an imported palette that lacks steps gets the missing steps generated from the palette's own colour, and keeps the given ones; an apply that leaves the role on a partial palette, or overwrites a given step, fails it", () => {
  const files = applyImport(
    importTailwind(
      "@theme { --color-brand-500: #2563eb; --color-brand-600: #1d4ed8; }",
    ),
  );
  const { resolved, uiColors } = overDefault(files);
  assert.equal(uiColors.primary, "brand");
  assert.equal(resolved.light["--ui-color-primary-500"], "#2563eb");
  assert.equal(resolved.light["--ui-color-primary-600"], "#1d4ed8");
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map(
    (step) => resolved.light[`--ui-color-primary-${step}`],
  );
  assert.equal(new Set(steps).size, 11);
});

await test("an imported neutral palette is the project's neutral and the one the neutral role reads, which Nuxt UI takes from old-neutral; an import that writes only one of the two fails it", () => {
  const warm = [
    "#fafaf9",
    "#f5f5f4",
    "#e7e5e4",
    "#d6d3d1",
    "#a8a29e",
    "#78716c",
    "#57534e",
    "#44403c",
    "#292524",
    "#1c1917",
    "#0c0a09",
  ];
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
  const theme = steps
    .map((step, index) => `--color-neutral-${step}: ${warm[index]};`)
    .join(" ");
  const { resolved, uiColors } = overDefault(
    applyImport(importTailwind(`@theme { ${theme} }`)),
  );
  assert.equal(uiColors.neutral, "neutral");
  for (const palette of ["ui-color-neutral", "color-neutral"])
    assert.deepEqual(
      steps.map((step) => resolved.light[`--${palette}-${step}`]),
      warm,
      palette,
    );
});

const STEPS = [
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
];

/** @param {Record<string, string>} given step to CSS color */
const brandLightness = (given) => {
  const theme = Object.entries(given)
    .map(([step, value]) => `--color-brand-${step}: ${value};`)
    .join(" ");
  const files = applyImport(importTailwind(`@theme { ${theme} }`));
  assert.equal(overDefault(files).uiColors.primary, "brand");
  const written = STEPS.map((step) =>
    cssAt(files, "light", `color.brand.${step}`),
  );
  const colors = written.map((css) => parseCssColor(css));
  for (const [step, value] of Object.entries(given)) {
    const kept = colors[STEPS.indexOf(step)].components;
    const expected = parseCssColor(value).components;
    for (const [index, component] of expected.entries())
      assert.ok(
        kept[index] === component || Math.abs(kept[index] - component) < 1e-9,
        `step ${step} kept`,
      );
  }
  return colors.map(lightnessOf);
};

/** @param {readonly number[]} lightness */
const assertFalling = (lightness, label) => {
  for (let index = 1; index < lightness.length; index++)
    assert.ok(
      lightness[index] <= lightness[index - 1],
      `${label}: step ${STEPS[index]} L=${lightness[index]} above step ${STEPS[index - 1]} L=${lightness[index - 1]}`,
    );
};

await test("the steps generated for a partial palette fall in lightness between the given ones; a generated step darker than a darker given step fails it", () => {
  assertFalling(
    brandLightness({
      300: "oklch(81% 0.117 11.638)",
      700: "oklch(51.4% 0.222 16.935)",
    }),
    "rose 300 and 700",
  );
  assertFalling(
    brandLightness({ 50: "#eff6ff", 950: "#172554" }),
    "blue 50 and 950",
  );
});

await test("any subset of a Tailwind palette's steps, completed, keeps the given steps and falls in lightness from 50 to 950", () => {
  const palettes = new Map();
  for (const [, name, step, value] of TAILWIND.matchAll(
    /--color-([a-z]+)-(\d+):\s*([^;]+);/g,
  ))
    palettes.set(name, { ...palettes.get(name), [step]: value });
  let state = 0x2545f491;
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
  for (const [name, palette] of palettes) {
    for (let round = 0; round < 6; round++) {
      const steps = STEPS.filter(() => random() < 0.3);
      if (steps.length === 0) steps.push(STEPS[Math.floor(random() * 11)]);
      const given = Object.fromEntries(
        steps.map((step) => [step, palette[step]]),
      );
      assertFalling(brandLightness(given), `${name} ${steps.join("+")}`);
    }
  }
});

await test("a font stack that reads a variable is a formula and no family; an import that takes var(--font-geist) for the name of a font fails it", () => {
  const proposal = importTailwind(
    "@theme { --font-sans: var(--font-geist), ui-sans-serif; }",
  );
  assert.deepEqual(proposal.rows, []);
  assert.deepEqual(
    proposal.leftovers.map(({ source, kind }) => [source, kind]),
    [["--font-sans", "formula"]],
  );
});

/** @param {string} css */
const placedFrom = (css) => {
  const proposal = importTailwind(css);
  return { proposal, files: applyImport(proposal) };
};

await test("the last declaration of a variable wins, a reference or a value; an import that links the references after the values gives #111111 for both and fails it", () => {
  const a = "--color-a-500: #111111;";
  for (const [b, expected] of [
    ["--color-b-500: var(--color-a-500); --color-b-500: #222222;", "#222222"],
    ["--color-b-500: #222222; --color-b-500: var(--color-a-500);", "#111111"],
  ]) {
    const { files } = placedFrom(`@theme { ${a} ${b} }`);
    assert.equal(cssAt(files, "light", "color.b.500"), expected);
  }
});

await test("a rule applies in each theme its selectors name, whatever else they name; an import that reads a rule only when all its selectors name one theme drops :root, .dark without a word and fails it", () => {
  for (const [css, light, dark] of [
    [":root, .dark { --radius-md: 9px; }", "9px", "9px"],
    [
      ":root, .light { --radius-md: 9px; } .dark { --radius-md: 3px; }",
      "9px",
      "3px",
    ],
    [
      ":root { --radius-md: 9px; } .dark, .night { --radius-md: 3px; }",
      "9px",
      "3px",
    ],
  ]) {
    const { files } = placedFrom(css);
    assert.equal(cssAt(files, "light", "radius.md"), light, css);
    assert.equal(cssAt(files, "dark", "radius.md"), dark, css);
  }
});

await test("a value under a color scheme query applies in that theme, also through a layer inside it, and one under another media query is left out with its reason; an import that reads @media print as the page's value fails it", () => {
  for (const [css, light, dark] of [
    [
      ":root { --radius-md: 9px; } @media (prefers-color-scheme: dark) { @layer base { :root { --radius-md: 3px; } } }",
      "9px",
      "3px",
    ],
    [
      ":root { --radius-md: 3px; } @media (prefers-color-scheme: light) { :root { --radius-md: 9px; } }",
      "9px",
      "3px",
    ],
  ]) {
    const { files } = placedFrom(css);
    assert.equal(cssAt(files, "light", "radius.md"), light, css);
    assert.equal(cssAt(files, "dark", "radius.md"), dark, css);
  }
  for (const query of [
    "print",
    "(min-width: 640px)",
    "not all and (prefers-color-scheme: dark)",
  ]) {
    const { proposal, files } = placedFrom(
      `:root { --radius-md: 9px; } @media ${query} { :root { --radius-md: 0px; } }`,
    );
    assert.equal(cssAt(files, "light", "radius.md"), "9px", query);
    assert.equal(cssAt(files, "dark", "radius.md"), "9px", query);
    assert.deepEqual(
      proposal.leftovers.map(({ source, kind }) => [source, kind]),
      [[`@media ${query} --radius-md`, "no-context"]],
    );
  }
});

await test("a theme variable whose escaped name no token can take, as --spacing-0\\.5, is left for the person to map; an import that places it refuses the whole theme and fails it", () => {
  const { proposal, files } = placedFrom(
    "@theme { --spacing-0\\.5: 2px; --radius-md: 9px; }",
  );
  const [spacing] = proposal.rows;
  assert.equal(spacing?.id, "--spacing-0\\.5");
  assert.equal(spacing?.target, undefined);
  assert.ok(spacing?.notes.some((note) => note.includes("letters, digits")));
  assert.equal(cssAt(files, "light", "radius.md"), "9px");
});

await test("a theme variable whose name the DMS default or the theme itself uses as a group is left for the person to map, one the DMS default nests deeper lands on that token, and a step of a name the DMS default holds as a token becomes a token beside it; an import that places --color-brand on color.brand, beside color.brand.claude, refuses the whole theme and fails it", () => {
  for (const [name, css] of [
    ["--color-brand", "@theme { --color-brand: #112233; --radius-md: 9px; }"],
    ["--color-gray", "@theme { --color-gray: #112233; --radius-md: 9px; }"],
    [
      "--color-acme",
      "@theme { --color-acme: #112233; --color-acme-500: #445566; --radius-md: 9px; }",
    ],
  ]) {
    const { proposal, files } = placedFrom(css);
    const row = proposal.rows.find(({ id }) => id === name);
    assert.equal(row?.target, undefined, name);
    assert.equal(row?.confidence, 0, name);
    assert.ok(
      row?.notes.some((note) => note.includes("group")),
      name,
    );
    assert.equal(cssAt(files, "light", "radius.md"), "9px", name);
  }
  const { files } = placedFrom(
    "@theme { --color-data-1: #112233; --color-brand-claude: #445566; --color-media-overlay: #778899; --color-media-overlay-500: #aabbcc; }",
  );
  const { resolved } = overDefault(files);
  assert.equal(resolved.light["--color-data-1"], "#112233");
  assert.equal(resolved.light["--color-brand-claude"], "#445566");
  assert.equal(resolved.light["--color-media-overlay"], "#778899");
  assert.equal(resolved.light["--color-media-overlay-500"], "#aabbcc");
});

await test("a role that reads a variable each theme sets keeps its color, and a role palette whose given step reads one is completed; an apply that looks for the color under every input alone drops the first and refuses the second, and fails it", () => {
  const hue = ":root { --hue: #7c3aed; } .dark { --hue: #a78bfa; }";
  const role = placedFrom(`${hue} :root { --primary: var(--hue); }`);
  assert.equal(role.proposal.roles.primary?.kind, "color");
  const { resolved, uiColors } = overDefault(role.files);
  assert.equal(uiColors.primary, "primary");
  assert.equal(resolved.light["--ui-primary"], "#7c3aed");
  const palette = placedFrom(
    `${hue} @theme { --color-brand-500: var(--hue); }`,
  );
  assert.equal(cssAt(palette.files, "light", "color.brand.500"), "#7c3aed");
  assert.equal(cssAt(palette.files, "dark", "color.brand.500"), "#a78bfa");
});

await test("the review reads a role's color through a variable each theme sets; a review that looks for it under every input alone says nothing of an almost white primary and fails it", () => {
  const warnings = reviewImport(
    importTailwind(
      ":root { --hue: #fdfdfd; --primary: var(--hue); } .dark { --hue: #fefefe; }",
    ),
  );
  assert.ok(warnings.some(({ kind }) => kind === "role-near-white"));
});
