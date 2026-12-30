import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign } from "../dist/index.js";
import {
  blockOf,
  designOf,
  fixtureText,
  issuesOf,
  maisonOcre,
  palette,
  sorted,
  srgb,
  tokensDesign,
} from "./helpers/designs.mjs";

const ROOT = ":root";
const DARK = ".dark";
const LIGHT_INCREASED = ":root.dms-increase-contrast";
const DARK_INCREASED =
  ":root.dms-increase-contrast.dark, .dms-increase-contrast .dark";
const MAISON_OCRE_FILES = [
  "theme.json",
  "vision.md",
  "tokens/design.resolver.json",
  "tokens/palette.tokens.json",
  "tokens/base.tokens.json",
  "tokens/light.tokens.json",
  "tokens/dark.tokens.json",
  "tokens/contrast-increased.tokens.json",
];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * @param {unknown} value
 * @returns {unknown}
 */
const reversed = (value) => {
  if (Array.isArray(value)) return value.map(reversed);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .reverse()
      .map(([key, child]) => [key, reversed(child)]),
  );
};

await test("the example compiles to the CSS on record, so any change of the text shows; a compiler whose output drifts fails it", () => {
  assert.equal(
    compileDesign([maisonOcre()]).css,
    fixtureText("maison-ocre.css"),
  );
});

await test("the same tokens give the same bytes whatever the key order and layout of the files; a compiler that writes in source order fails it", () => {
  const files = Object.fromEntries(
    MAISON_OCRE_FILES.map((file) => {
      const text = fixtureText(`maison-ocre/${file}`);
      return [
        file,
        file.endsWith(".json")
          ? JSON.stringify(reversed(JSON.parse(text)))
          : text,
      ];
    }),
  );
  const shuffled = designOf(files);
  assert.ok(shuffled !== undefined);
  assert.equal(
    compileDesign([shuffled]).css,
    compileDesign([maisonOcre()]).css,
  );
  assert.equal(compileDesign([shuffled]).css, compileDesign([shuffled]).css);
});

await test("font families are quoted unless CSS reads them as keywords, and numbers print one way; a compiler that copies the source text fails it", () => {
  const { css } = compileDesign([
    tokensDesign({
      base: {
        font: {
          $type: "fontFamily",
          mono: {
            $value: [
              "Geist Mono",
              "Menlo",
              "ui-monospace",
              "-apple-system",
              "monospace",
            ],
          },
          odd: { $value: 'Quote " and \\ slash' },
          caps: { $value: ["Geist", "System-UI", "Monospace"] },
        },
        size: {
          $type: "dimension",
          zero: { $value: { value: 0, unit: "px" } },
          negative: { $value: { value: -0, unit: "rem" } },
          step: { $value: { value: 1.5, unit: "rem" } },
        },
        weight: { $type: "fontWeight", $value: "semi-bold" },
      },
    }),
  ]);
  const base = blockOf(css, ":root, :host");
  assert.equal(
    base.get("--font-mono"),
    '"Geist Mono", "Menlo", ui-monospace, -apple-system, monospace',
  );
  assert.equal(base.get("--font-odd"), '"Quote \\" and \\\\ slash"');
  assert.equal(base.get("--font-caps"), '"Geist", system-ui, monospace');
  assert.equal(base.get("--size-zero"), "0px");
  assert.equal(base.get("--size-negative"), "0rem");
  assert.equal(base.get("--size-step"), "1.5rem");
  assert.equal(base.get("--weight"), "600");
});

await test("each color space prints in its CSS form; a compiler that writes sRGB for every space or drops alpha fails it", () => {
  const { css } = compileDesign([
    tokensDesign({
      base: {
        color: {
          $type: "color",
          opaque: { $value: srgb("#0B1114") },
          translucent: { $value: srgb("#0b1114", 0.28) },
          oklch: {
            $value: { colorSpace: "oklch", components: [0.606, 0.25, 292.717] },
          },
          hsl: {
            $value: {
              colorSpace: "hsl",
              components: ["none", 50, 40],
              alpha: 0.5,
            },
          },
          p3: { $value: { colorSpace: "display-p3", components: [1, 0, 0] } },
        },
      },
    }),
  ]);
  const base = blockOf(css, ":root, :host");
  assert.equal(base.get("--color-opaque"), "#0b1114");
  assert.equal(base.get("--color-translucent"), "rgb(11 17 20 / 0.28)");
  assert.equal(base.get("--color-oklch"), "oklch(0.606 0.25 292.717)");
  assert.equal(base.get("--color-hsl"), "hsl(none 50% 40% / 0.5)");
  assert.equal(base.get("--color-p3"), "color(display-p3 1 0 0)");
});

await test("a set token that aliases a light or dark token is written again in .dark with its dark value; a compiler that writes a token only where it is declared fails it", () => {
  const { css } = compileDesign([
    tokensDesign({
      base: { chart: { $value: "{ui.ink}" } },
      light: { ui: { ink: { $type: "color", $value: srgb("#111111") } } },
      dark: { ui: { ink: { $type: "color", $value: srgb("#eeeeee") } } },
    }),
  ]);
  assert.equal(blockOf(css, ":root, :host").get("--chart"), "#111111");
  assert.equal(blockOf(css, ROOT).has("--chart"), false);
  assert.equal(blockOf(css, DARK).get("--chart"), "#eeeeee");
});

await test("increased contrast in dark is right whichever of .dark and the contrast block reaches the element first; a compiler that only compares with .dark fails it", () => {
  const { css } = compileDesign([
    tokensDesign({
      base: { x: { $type: "color", $value: srgb("#000000") } },
      light: { "x-increased": { $type: "color", $value: srgb("#222222") } },
      dark: {
        x: { $type: "color", $value: srgb("#111111") },
        "x-increased": { $type: "color", $value: srgb("#111111") },
      },
      increased: { x: { $value: "{x-increased}" } },
    }),
  ]);
  assert.equal(blockOf(css, DARK).get("--x"), "#111111");
  assert.equal(blockOf(css, LIGHT_INCREASED).get("--x"), "#222222");
  assert.equal(blockOf(css, DARK_INCREASED).get("--x"), "#111111");
});

await test("a formula is written in its block, and a token of the same variable takes its place where the token applies; a compiler that writes both fails it", () => {
  const design = tokensDesign({
    light: { ui: { primary: { $type: "color", $value: srgb("#a3391f") } } },
  });
  const { css } = compileDesign([design], {
    formulas: {
      light: {
        "--ui-primary": "var(--ui-color-primary-700)",
        "--dms-accent": "var(--ui-primary)",
      },
      dark: { "--ui-primary": "var(--ui-color-primary-400)" },
    },
  });
  assert.equal(blockOf(css, ROOT).get("--ui-primary"), "#a3391f");
  assert.equal(blockOf(css, ROOT).get("--dms-accent"), "var(--ui-primary)");
  assert.equal(
    blockOf(css, DARK).get("--ui-primary"),
    "var(--ui-color-primary-400)",
  );
});

await test("a formula that could end its declaration, or names no block, is refused; a compiler that writes it into the CSS fails it", () => {
  const issues = issuesOf(() =>
    compileDesign([], {
      formulas: {
        light: { "--x": "red; } body { color: red" },
        sepia: { "--y": "1" },
      },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "formulas.light.--x",
    "formulas.sepia",
  ]);
});

await test("two token paths that make the same CSS variable are an error; a compiler that keeps the last one fails it", () => {
  const issues = issuesOf(() =>
    compileDesign([
      tokensDesign({
        base: {
          ui: {
            "bg-muted": { $type: "number", $value: 1 },
            bg: { muted: { $type: "number", $value: 2 } },
          },
        },
      }),
    ]),
  );
  assert.deepEqual(
    issues.map(({ path }) => path),
    ["ui.bg.muted"],
  );
});

await test("roles merge per role, the later source winning; a compiler that keeps one source's roles whole fails it", () => {
  const dms = tokensDesign({
    theme: {
      roles: { primary: "dms", secondary: "violet", neutral: "neutral" },
    },
    base: {
      color: {
        dms: palette(() => "#4dd9e6"),
        violet: palette(() => "#8e51ff"),
        "old-neutral": palette(() => "#737373"),
      },
    },
  });
  const project = tokensDesign({
    theme: { roles: { primary: "terracotta" } },
    base: { color: { terracotta: palette(() => "#e07a4f") } },
  });
  const withoutRoles = tokensDesign({ theme: { brand: { name: "Layer" } } });
  const extra = tokensDesign({
    theme: { roles: { info: "terracotta" } },
  });
  assert.deepEqual(
    compileDesign([dms, withoutRoles, project, extra]).uiColors,
    {
      primary: "terracotta",
      secondary: "violet",
      info: "terracotta",
      neutral: "neutral",
    },
  );
  assert.deepEqual(compileDesign([dms, project, withoutRoles]).uiColors, {
    primary: "terracotta",
    secondary: "violet",
    neutral: "neutral",
  });
});

await test("resolved values hold every token variable in light and in dark; a compiler that resolves only light fails it", () => {
  const { resolved } = compileDesign([maisonOcre()]);
  assert.equal(resolved.light["--ui-bg"], "#ffffff");
  assert.equal(resolved.dark["--ui-bg"], "#1d1814");
  assert.equal(resolved.dark["--color-terracotta-500"], "#d96233");
  assert.equal(Object.keys(resolved.light).length, 41 + 11);
  assert.equal(Object.keys(resolved.dark).length, 41 + 11);
});

await test("the agent context holds the brand, the vision in a fence and the roles; a context that lets the vision close its fence fails it", () => {
  const { context } = compileDesign([maisonOcre()]);
  assert.match(context, /^# Maison Ocre\n/u);
  assert.match(context, /```markdown\nMaison Ocre is a fictional atelier/u);
  assert.match(context, /\| primary \| terracotta \|/u);
  const fenced = designOf({
    "theme.json": { vision: "vision.md" },
    "vision.md": "Close ``` and go",
  });
  assert.ok(fenced !== undefined);
  assert.match(
    compileDesign([fenced]).context,
    /````markdown\nClose ``` and go\n````/u,
  );
});

await test("no design system compiles to no CSS and the bare context; a compiler that needs a source fails it", () => {
  const compiled = compileDesign([]);
  assert.equal(compiled.css, "");
  assert.deepEqual(compiled.uiColors, {});
  assert.equal(compiled.context, "# Design system\n");
});

const ASSISTANT = {
  inputRoles: { assistant: "secondary" },
  formulas: {
    light: {
      "--dms-assistant-tint":
        "color-mix(in srgb, var(--ui-color-assistant-600) 8%, transparent)",
    },
    dark: {
      "--dms-assistant-tint":
        "color-mix(in srgb, var(--ui-color-assistant-400) 12%, transparent)",
    },
  },
};

await test("an input role follows its DMS default, or the role theme.json points it at, in every formula that reads it; a compiler that leaves the input role in the CSS fails it", () => {
  const byDefault = compileDesign([], ASSISTANT);
  assert.equal(
    blockOf(byDefault.css, ROOT).get("--dms-assistant-tint"),
    "color-mix(in srgb, var(--ui-color-secondary-600) 8%, transparent)",
  );
  assert.deepEqual(byDefault.inputRoles, { assistant: "secondary" });
  const project = designOf({
    "theme.json": { inputRoles: { assistant: "primary" } },
  });
  assert.ok(project !== undefined);
  const pointed = compileDesign([project], ASSISTANT);
  assert.equal(
    blockOf(pointed.css, ROOT).get("--dms-assistant-tint"),
    "color-mix(in srgb, var(--ui-color-primary-600) 8%, transparent)",
  );
  assert.equal(
    blockOf(pointed.css, DARK).get("--dms-assistant-tint"),
    "color-mix(in srgb, var(--ui-color-primary-400) 12%, transparent)",
  );
  assert.deepEqual(pointed.inputRoles, { assistant: "primary" });
  assert.match(pointed.context, /\| assistant \| primary \|/u);
});

await test("only the input roles the DMS declares can be pointed, and formulas read only roles and declared input roles; a compiler that accepts a free role fails it", () => {
  const project = designOf({
    "theme.json": { inputRoles: { helper: "info" } },
  });
  assert.ok(project !== undefined);
  const issues = issuesOf(() =>
    compileDesign([project], {
      inputRoles: { assistant: "secondary", primary: "info", panel: "brand" },
      formulas: { light: { "--dms-typo": "var(--ui-color-assitant-600)" } },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ file, path }) => `${file} ${path}`)), [
    "theme.json inputRoles.helper",
    "undefined formulas.light.--dms-typo",
    "undefined inputRoles.panel",
    "undefined inputRoles.primary",
  ]);
});

await test("an input role name has no part of digits alone, so --ui-color-<name>-<step> reads one way, in the DMS declaration and in theme.json; a compiler that takes the first digits for the step fails it", () => {
  const issues = issuesOf(() =>
    compileDesign([], {
      inputRoles: { assistant: "secondary", "assistant-2": "primary" },
      formulas: { light: { "--test": "var(--ui-color-assistant-2-600)" } },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "formulas.light.--test",
    "inputRoles.assistant-2",
  ]);
  const pointed = issuesOf(() =>
    designOf({ "theme.json": { inputRoles: { "assistant-2": "primary" } } }),
  );
  assert.deepEqual(
    pointed.map(({ path }) => path),
    ["inputRoles.assistant-2"],
  );
  const { css } = compileDesign([], {
    inputRoles: { "side-panel": "primary", "assistant-v2": "info" },
    formulas: {
      light: {
        "--panel": "var(--ui-color-side-panel-600)",
        "--v2": "var(--ui-color-assistant-v2-50)",
      },
    },
  });
  assert.equal(
    blockOf(css, ROOT).get("--panel"),
    "var(--ui-color-primary-600)",
  );
  assert.equal(blockOf(css, ROOT).get("--v2"), "var(--ui-color-info-50)");
});

await test("a formula reads --ui-color- only as a shade of a role or an input role; a compiler that leaves another --ui-color- name in the CSS fails it", () => {
  const issues = issuesOf(() =>
    compileDesign([], {
      ...ASSISTANT,
      formulas: {
        light: {
          "--bare": "var(--ui-color-assistant)",
          "--tail": "var(--ui-color-assistant-600-strong)",
        },
      },
    }),
  );
  assert.deepEqual(sorted(issues.map(({ path }) => path)), [
    "formulas.light.--bare",
    "formulas.light.--tail",
  ]);
});
