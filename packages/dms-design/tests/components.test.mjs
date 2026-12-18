import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import {
  compileDesign,
  dmsDefaultDesign,
  SETTING_STEPS,
} from "../dist/index.js";
import { designOf, issuesOf } from "./helpers/designs.mjs";

/**
 * @param {Record<string, unknown>} components
 * @param {...Record<string, unknown>} more
 */
const compiled = (components, ...more) =>
  compileDesign([
    designOf({ "theme.json": { components } }),
    ...more.map((next) => designOf({ "theme.json": { components: next } })),
  ]);

const BUTTON = ':is(.dms-atom--button, [data-dms-atom~="button"])';

/** @param {string} css */
const rules = (css) =>
  css
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.includes("{") && !line.startsWith("@layer"));

await test("a radius set on every button styles every instance by its marker, outside the editor's chrome, with no ui config (fails when a setting needs a class only design/ adds, which a draft cannot)", () => {
  const { ui, css } = compiled({ button: { "*": { radius: "full" } } });
  assert.deepEqual(ui, {});
  assert.deepEqual(rules(css), [
    `${BUTTON}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { border-radius: calc(infinity * 1px); }`,
  ]);
});

await test("a role adds its colour marker and a variant its colour and fill markers, so each narrower scope weighs more (fails when a variant's value loses to its role's)", () => {
  const { css } = compiled({
    button: {
      "*": { radius: "sm" },
      primary: { radius: "md" },
      "primary-solid": { radius: "lg" },
    },
  });
  assert.deepEqual(rules(css), [
    `${BUTTON}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { border-radius: var(--radius-sm); }`,
    `${BUTTON}.dms-atom-color--primary:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { border-radius: var(--radius-md); }`,
    `${BUTTON}.dms-atom-color--primary.dms-atom-variant--primary-solid:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { border-radius: var(--radius-lg); }`,
  ]);
});

await test("padding and text reach labelled buttons only, so an icon-only button keeps its square (fails when the box reaches square instances)", () => {
  const { css } = compiled({
    button: { "neutral-ghost": { padX: "3", text: "sm" } },
  });
  assert.deepEqual(rules(css), [
    `${BUTTON}.dms-atom-color--neutral.dms-atom-variant--neutral-ghost:not(.dms-atom-square):not(:is([data-dms-chrome], [data-dms-design-surface]) *) { padding-inline: calc(var(--spacing) * 3); font-size: var(--text-sm); line-height: var(--text-sm--line-height); }`,
  ]);
});

await test("a field's settings style its <input>, and its inline padding keeps the start that holds a leading icon (fails when padding-inline overwrites the icon's room)", () => {
  const { css } = compiled({ input: { "*": { padX: "4" } } });
  const field = ':is(.dms-atom--input, [data-dms-atom~="input"])';
  assert.deepEqual(rules(css), [
    `${field} [data-slot="base"]:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { padding-inline-end: calc(var(--spacing) * 4); }`,
    `${field}:not(.dms-atom-leading) [data-slot="base"]:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { padding-inline-start: calc(var(--spacing) * 4); }`,
  ]);
});

await test("a card's radius reaches every card frame of the DMS by its attribute and UCard by its class (fails when a DMS card frame keeps its corner)", () => {
  const { css } = compiled({ card: { "*": { radius: "none" } } });
  assert.match(css, /--dms-radius-card: 0;/u);
  assert.deepEqual(
    rules(css).filter((line) => line !== ":root {"),
    [
      ':is(.dms-atom--card, [data-dms-atom~="card"]):not(:is([data-dms-chrome], [data-dms-design-surface]) *) { border-radius: 0; }',
    ],
  );
});

await test("the fill and the color role are defaults of the whole atom (fails when they compile to rules or are accepted on a variant)", () => {
  const { ui, css } = compiled({
    button: { "*": { fill: "soft", color: "neutral" } },
  });
  assert.deepEqual(ui, {
    button: { defaultVariants: { variant: "soft", color: "neutral" } },
  });
  assert.doesNotMatch(css, /@layer utilities/u);
  const issues = issuesOf(() =>
    compiled({ button: { primary: { fill: "soft" } } }),
  );
  assert.ok(issues.some((issue) => /whole atom/u.test(issue.message)));
});

await test("the editor's surfaces get rules of their own, which the dashboard's do not reach (fails when the editor cannot draw a design other than design/, or when the dashboard's rules still reach a design surface)", () => {
  const { css, componentsCss } = compiled({
    button: { "*": { radius: "full" } },
  });
  assert.deepEqual(rules(componentsCss), [
    `[data-dms-design-surface] ${BUTTON} { border-radius: calc(infinity * 1px); }`,
  ]);
  assert.doesNotMatch(css, /^\s*\[data-dms-design-surface\]/mu);
  assert.deepEqual(rules(css), [
    `${BUTTON}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { border-radius: calc(infinity * 1px); }`,
  ]);
});

await test("every corner step draws a value the page declares: xs to xl through the DMS's radius variables, 2xl as four radius units (fails when a step reads a variable nothing declares, as --radius-2xl, which Tailwind inlines into rounded-2xl)", () => {
  const declared = new Set(
    Object.values(dmsDefaultDesign().formulas).flatMap((block) =>
      Object.keys(block ?? {}),
    ),
  );
  for (const step of SETTING_STEPS.radius) {
    const { componentsCss } = compiled({ card: { "*": { radius: step } } });
    const read = [...componentsCss.matchAll(/var\((--[\w-]+)\)/gu)].map(
      (match) => match[1],
    );
    for (const name of read) {
      assert.ok(declared.has(name), `${step} reads ${name}`);
    }
  }
  assert.match(
    compiled({ card: { "*": { radius: "2xl" } } }).componentsCss,
    /border-radius: calc\(var\(--ui-radius\) \* 4\);/u,
  );
});

await test("only the closed list compiles: an unknown atom, a value off the steps or a scope a whole-atom atom lacks is refused (fails when theme.json takes any setting)", () => {
  for (const components of [
    { slider: { "*": { radius: "md" } } },
    { button: { "*": { radius: "13px" } } },
    { button: { purple: { radius: "md" } } },
    { card: { primary: { radius: "md" } } },
    { card: { "*": { padX: "2" } } },
  ]) {
    assert.throws(() => compiled(components), {
      name: "DesignError",
    });
  }
});

await test("a later design system wins per atom, scope and setting, and keeps the rest (fails when a project's setting drops the layer's other ones)", () => {
  const { css } = compiled(
    { button: { "*": { radius: "sm", padX: "2" } } },
    { button: { "*": { radius: "lg" } } },
  );
  assert.deepEqual(rules(css), [
    `${BUTTON}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { border-radius: var(--radius-lg); }`,
    `${BUTTON}:not(.dms-atom-square):not(:is([data-dms-chrome], [data-dms-design-surface]) *) { padding-inline: calc(var(--spacing) * 2); }`,
  ]);
});

await test("a design system without settings compiles the same CSS, no ui and no surface rules (fails when an empty list adds bytes)", () => {
  const without = compileDesign([designOf({ "theme.json": {} })]);
  const empty = compiled({});
  assert.equal(empty.css, without.css);
  assert.deepEqual(empty.ui, {});
  assert.equal(empty.componentsCss, "");
});

const LABEL = ':is(.dms-atom--label, [data-dms-atom~="label"])';

await test("a label's case, tracking and weight compile to text-transform, letter-spacing and font-weight on every label by its marker, outside the editor's chrome, and in the editor's surfaces under their own selector, with no ui config (fails when a setting needs a Nuxt UI class a DMS label lacks, or reads a variable of another name)", () => {
  const { ui, css, componentsCss } = compiled({
    label: {
      "*": { case: "uppercase", tracking: "widest", weight: "semibold" },
    },
  });
  assert.deepEqual(ui, {});
  assert.deepEqual(rules(css), [
    `${LABEL}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { text-transform: uppercase; letter-spacing: var(--tracking-widest); font-weight: var(--font-weight-semibold); }`,
  ]);
  assert.deepEqual(rules(componentsCss), [
    `[data-dms-design-surface] ${LABEL} { text-transform: uppercase; letter-spacing: var(--tracking-widest); font-weight: var(--font-weight-semibold); }`,
  ]);
});

await test("each label setting compiles alone, and case none writes text-transform: none so a design can lift the eyebrow's uppercase (fails when none writes nothing, or one setting drags the others in)", () => {
  assert.deepEqual(rules(compiled({ label: { "*": { case: "none" } } }).css), [
    `${LABEL}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { text-transform: none; }`,
  ]);
  assert.deepEqual(
    rules(compiled({ label: { "*": { tracking: "normal" } } }).css),
    [
      `${LABEL}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { letter-spacing: var(--tracking-normal); }`,
    ],
  );
  assert.deepEqual(
    rules(compiled({ label: { "*": { weight: "medium" } } }).css),
    [
      `${LABEL}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { font-weight: var(--font-weight-medium); }`,
    ],
  );
});

await test("the label takes every choice of its three settings and refuses another value, a role scope and the settings of the other atoms (fails when a free string, a scope or a padding is accepted)", () => {
  for (const key of /** @type {const} */ (["case", "tracking", "weight"])) {
    for (const value of SETTING_STEPS[key]) {
      assert.doesNotThrow(
        () => compiled({ label: { "*": { [key]: value } } }),
        `${key} ${value}`,
      );
    }
  }
  assert.deepEqual(SETTING_STEPS.case, [
    "none",
    "uppercase",
    "lowercase",
    "capitalize",
  ]);
  assert.deepEqual(SETTING_STEPS.weight, ["normal", "medium", "semibold"]);
  for (const components of [
    { label: { "*": { case: "title" } } },
    { label: { "*": { tracking: "loose" } } },
    { label: { "*": { weight: "bold" } } },
    { label: { "*": { weight: "600" } } },
    { label: { primary: { case: "uppercase" } } },
    { label: { "primary-solid": { case: "uppercase" } } },
    { label: { "*": { padX: "2" } } },
    { label: { "*": { radius: "md" } } },
    { label: { "*": { fill: "soft" } } },
    { label: { "*": { color: "primary" } } },
    { button: { "*": { case: "uppercase" } } },
  ]) {
    assert.throws(() => compiled(components), { name: "DesignError" });
  }
});

await test("the label's settings read variables Tailwind's theme declares: --tracking-<step> for every tracking and --font-weight-<step> for every weight (fails when a step names a variable Tailwind has no value for)", async () => {
  const theme = await readFile(
    createRequire(import.meta.url).resolve("tailwindcss/theme.css"),
    "utf8",
  );
  for (const step of SETTING_STEPS.tracking) {
    assert.ok(theme.includes(`--tracking-${step}:`), `--tracking-${step}`);
  }
  for (const step of SETTING_STEPS.weight) {
    assert.ok(
      theme.includes(`--font-weight-${step}:`),
      `--font-weight-${step}`,
    );
  }
});

await test("a label with no settings adds no rule, and a later design system's label settings win per setting while keeping the rest (fails when an empty label adds bytes, or a project's weight drops the layer's case)", () => {
  assert.equal(compiled({ label: { "*": {} } }).componentsCss, "");
  const { css } = compiled(
    { label: { "*": { case: "uppercase", weight: "medium" } } },
    { label: { "*": { weight: "normal" } } },
  );
  assert.deepEqual(rules(css), [
    `${LABEL}:not(:is([data-dms-chrome], [data-dms-design-surface]) *) { text-transform: uppercase; font-weight: var(--font-weight-normal); }`,
  ]);
});
