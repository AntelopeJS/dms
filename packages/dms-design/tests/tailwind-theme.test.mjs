import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign, dmsDefaultDesign } from "../dist/index.js";
import { blockOf, srgb, tokensDesign } from "./helpers/designs.mjs";
import { tailwindBuild } from "./helpers/tailwind.mjs";

/**
 * @param {string} css
 * @param {string} selector
 * @returns {string}
 */
const ruleOf = (css, selector) => {
  const start = css.indexOf(`${selector} {`);
  return start === -1 ? "" : css.slice(start, css.indexOf("}", start) + 1);
};

await test("in a Tailwind v4 build, the theme of the DMS default gives text-3xs, text-2xs and text-md with their line heights, the dms and neutral palette classes and the font families, while Tailwind declares none of their values, which the compiled CSS gives; a theme Tailwind cannot read, or one that has it write the values a second time, fails it", async () => {
  const dms = dmsDefaultDesign();
  const { tailwindTheme } = compileDesign(dms.sources, dms);
  const css = await tailwindBuild(tailwindTheme, [
    "text-3xs",
    "text-2xs",
    "text-md",
    "text-xs",
    "bg-dms-500",
    "bg-neutral-100",
    "font-sans",
    "font-mono",
    "font-heading",
  ]);
  for (const [step, size, leading] of [
    ["3xs", "0.625rem", "1.4"],
    ["2xs", "0.6875rem", "1.4545454545454546"],
    ["md", "0.8125rem", "1.5384615384615385"],
  ]) {
    const rule = ruleOf(css, `.text-${step}`);
    assert.ok(
      rule.includes(`font-size: var(--text-${step}, ${size});`),
      rule || `no .text-${step}`,
    );
    assert.ok(
      rule.includes(
        `line-height: var(--tw-leading, var(--text-${step}--line-height, ${leading}));`,
      ),
      rule,
    );
  }
  assert.ok(ruleOf(css, ".text-xs").includes("font-size: var(--text-xs);"));
  assert.ok(
    ruleOf(css, ".bg-dms-500").includes(
      "background-color: var(--color-dms-500, #2dc1cf);",
    ),
  );
  assert.ok(
    ruleOf(css, ".bg-neutral-100").includes(
      "background-color: var(--color-neutral-100, #eef1f3);",
    ),
  );
  assert.match(ruleOf(css, ".font-sans"), /font-family: var\(--font-sans, /u);
  assert.match(ruleOf(css, ".font-mono"), /font-family: var\(--font-mono, /u);
  assert.match(
    ruleOf(css, ".font-heading"),
    /font-family: var\(--font-heading, /u,
  );
  const registered = [...tailwindTheme.matchAll(/^ {2}(--[\w-]+):/gmu)].map(
    (match) => match[1] ?? "",
  );
  assert.equal(registered.length, 59);
  for (const variable of registered) {
    assert.ok(!css.includes(`${variable}:`), `Tailwind declares ${variable}`);
  }
});

await test("the theme names, in Tailwind's color, font, text and default namespaces, what the CSS declares under the default input, and leaves to Tailwind a token it declares that a project changes in dark only; a theme that names that token, which would take Tailwind's light value away, or that names other namespaces, fails it", () => {
  const mirror = tokensDesign({
    base: {
      $extensions: { "com.antelopejs.dms": { declaredBy: "tailwindcss" } },
      color: {
        violet: {
          600: {
            $type: "color",
            $value: {
              colorSpace: "oklch",
              components: [0.541, 0.281, 293.009],
            },
          },
        },
      },
    },
    light: {},
    dark: {},
  });
  const project = tokensDesign({
    base: {
      color: { cloud: { 500: { $type: "color", $value: srgb("#3b82f6") } } },
      dur: { fast: { $type: "duration", $value: { value: 120, unit: "ms" } } },
    },
    light: {
      text: {
        lead: { $type: "dimension", $value: { value: 1.125, unit: "rem" } },
      },
    },
    dark: {
      color: { violet: { 600: { $type: "color", $value: srgb("#6d28d9") } } },
    },
  });
  assert.equal(
    compileDesign([mirror, project]).tailwindTheme,
    "@theme reference {\n  --color-cloud-500: #3b82f6;\n  --text-lead: 1.125rem;\n}\n",
  );
});

await test("in a Tailwind v4 build, the theme of the DMS default gives the classes shadow-halo-sm, shadow-halo, shadow-halo-lg, shadow-halo-xl, shadow-glow, shadow-edge and shadow-edge-end, bg-media-overlay/60, from-media-overlay/75, text-on-media-overlay, bg-data-3, bg-data-3/12, text-data-3, fill-data-3, text-brand-claude and bg-brand-claude/12, each reading its variable so it follows the theme, and leaves Tailwind's shadow-xs to shadow-2xl as Tailwind writes them; a theme that inlines a shadow, names a class's color as a literal, or names --shadow-sm fails it", async () => {
  const dms = dmsDefaultDesign();
  const { tailwindTheme } = compileDesign(dms.sources, dms);
  const css = await tailwindBuild(tailwindTheme, [
    "shadow-halo-sm",
    "shadow-halo",
    "shadow-halo-lg",
    "shadow-halo-xl",
    "shadow-glow",
    "shadow-edge",
    "shadow-edge-end",
    "bg-media-overlay/60",
    "from-media-overlay/75",
    "text-on-media-overlay",
    "bg-data-3",
    "bg-data-3/12",
    "text-data-3",
    "fill-data-3",
    "text-brand-claude",
    "bg-brand-claude/12",
  ]);
  for (const name of [
    "halo-sm",
    "halo",
    "halo-lg",
    "halo-xl",
    "glow",
    "edge",
    "edge-end",
  ]) {
    assert.ok(
      ruleOf(css, `.shadow-${name}`).includes(
        `--tw-shadow: var(--shadow-${name});`,
      ),
      ruleOf(css, `.shadow-${name}`) || `no .shadow-${name}`,
    );
  }
  for (const [selector, declaration] of [
    [
      ".text-on-media-overlay",
      "color: var(--color-on-media-overlay, #ffffff);",
    ],
    [".bg-data-3", "background-color: var(--color-data-3, #2b7fff);"],
    [".text-data-3", "color: var(--color-data-3, #2b7fff);"],
    [".fill-data-3", "fill: var(--color-data-3, #2b7fff);"],
    [".text-brand-claude", "color: var(--color-brand-claude, #d97757);"],
  ]) {
    assert.ok(ruleOf(css, selector).includes(declaration), selector);
  }
  for (const [selector, variable] of [
    [".bg-media-overlay\\/60", "--color-media-overlay"],
    [".from-media-overlay\\/75", "--color-media-overlay"],
    [".bg-data-3\\/12", "--color-data-3"],
    [".bg-brand-claude\\/12", "--color-brand-claude"],
  ]) {
    assert.ok(ruleOf(css, selector).includes(`var(${variable}, `), selector);
  }
  const scale = ["xs", "sm", "md", "lg", "xl", "2xl"].map(
    (step) => `shadow-${step}`,
  );
  const own = await tailwindBuild(tailwindTheme, scale);
  const plain = await tailwindBuild("", scale);
  assert.equal(own, plain);
});

await test("a token Tailwind declares, set in light alone, keeps Tailwind's value in dark, as resolved holds it, and one set in dark alone writes nothing in light; a compiler that leaves Tailwind's value out of .dark shows the light one there and fails it", () => {
  const dms = dmsDefaultDesign();
  const compiled = (/** @type {"light" | "dark"} */ theme) =>
    compileDesign(
      [
        ...dms.sources,
        tokensDesign({
          [theme]: {
            color: {
              zinc: { 900: { $type: "color", $value: srgb("#ff0000") } },
            },
          },
        }),
      ],
      dms,
    );
  const variable = "--color-zinc-900";
  const light = compiled("light");
  assert.equal(blockOf(light.css, ":root").get(variable), "#ff0000");
  assert.equal(
    blockOf(light.css, ".dark").get(variable),
    "oklch(0.21 0.006 285.885)",
  );
  const dark = compiled("dark");
  assert.equal(blockOf(dark.css, ":root").get(variable), undefined);
  assert.equal(blockOf(dark.css, ".dark").get(variable), "#ff0000");
});
