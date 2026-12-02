import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign } from "../dist/index.js";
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

/** @param {string} css @param {string} selector */
const ruleOf = (css, selector) =>
  css.split("\n").find((line) => line.trim().startsWith(selector));

await test("a radius set on every button reaches every instance by a slot class its rule styles (fails when the setting is dropped or reaches the editor chrome)", () => {
  const { ui, css } = compiled({ button: { "*": { radius: "full" } } });
  assert.deepEqual(ui.button, {
    compoundVariants: [{ class: { base: "dms-tune-button--all" } }],
  });
  assert.equal(
    ruleOf(css, ".dms-tune-button--all:"),
    "  .dms-tune-button--all:not([data-dms-chrome] *), [data-dms-design-surface] .dms-tune-button--all { border-radius: calc(infinity * 1px); }",
  );
  assert.match(css, /@layer utilities \{/u);
});

await test("a variant beats its role, and the role beats the whole atom (fails when the narrower scope does not weigh more)", () => {
  const { ui, css } = compiled({
    button: {
      "*": { radius: "sm" },
      primary: { radius: "md" },
      "primary-solid": { radius: "lg" },
    },
  });
  assert.deepEqual(ui.button.compoundVariants, [
    { class: { base: "dms-tune-button--all" } },
    { color: "primary", class: { base: "dms-tune-button--primary" } },
    {
      color: "primary",
      variant: "solid",
      class: { base: "dms-tune-button--primary-solid" },
    },
  ]);
  assert.ok(ruleOf(css, ".dms-tune-button--all:not"));
  assert.ok(
    ruleOf(css, ".dms-tune-button--primary.dms-tune-button--primary:not"),
  );
  assert.ok(
    ruleOf(
      css,
      ".dms-tune-button--primary-solid.dms-tune-button--primary-solid.dms-tune-button--primary-solid:not",
    ),
  );
});

await test("padding and text reach labelled buttons only, so an icon-only button keeps its square (fails when the box reaches square instances)", () => {
  const { ui, css } = compiled({
    button: { "neutral-ghost": { padX: "3", text: "sm" } },
  });
  assert.deepEqual(ui.button.compoundVariants, [
    {
      color: "neutral",
      variant: "ghost",
      square: false,
      class: { base: "dms-tune-button--neutral-ghost-box" },
    },
  ]);
  assert.match(
    css,
    /\[data-dms-design-surface\] \.dms-tune-button--neutral-ghost-box(?:\.dms-tune-button--neutral-ghost-box){2} \{ padding-inline: calc\(var\(--spacing\) \* 3\); font-size: var\(--text-sm\); line-height: var\(--text-sm--line-height\); \}/u,
  );
});

await test("a field's inline padding keeps the start that holds a leading icon (fails when padding-inline overwrites the icon's room)", () => {
  const { ui, css } = compiled({ input: { "*": { padX: "4" } } });
  assert.deepEqual(ui.input, {
    compoundVariants: [
      { class: { base: "dms-tune-input--all-box" } },
      { leading: false, class: { base: "dms-tune-input--all-start" } },
    ],
  });
  assert.match(css, /--all-box \{ padding-inline-end: /u);
  assert.match(css, /--all-start \{ padding-inline-start: /u);
  assert.doesNotMatch(css, /padding-inline: /u);
});

await test("the fill and the color role are defaults of the whole atom (fails when they compile to classes or are accepted on a variant)", () => {
  const { ui, css } = compiled({
    button: { "*": { fill: "soft", color: "neutral" } },
  });
  assert.deepEqual(ui.button, {
    defaultVariants: { variant: "soft", color: "neutral" },
  });
  assert.doesNotMatch(css, /@layer utilities/u);
  const issues = issuesOf(() =>
    compiled({ button: { primary: { fill: "soft" } } }),
  );
  assert.ok(issues.some((issue) => /whole atom/u.test(issue.message)));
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
  const { ui } = compiled(
    { button: { "*": { radius: "sm", padX: "2" } } },
    { button: { "*": { radius: "lg" } } },
  );
  assert.deepEqual(ui.button, {
    compoundVariants: [
      { class: { base: "dms-tune-button--all" } },
      { square: false, class: { base: "dms-tune-button--all-box" } },
    ],
  });
});

await test("a design system without settings compiles the same CSS and no ui (fails when an empty list adds bytes)", () => {
  const without = compileDesign([designOf({ "theme.json": {} })]);
  const empty = compiled({});
  assert.equal(empty.css, without.css);
  assert.deepEqual(empty.ui, {});
});
