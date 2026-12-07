import assert from "node:assert/strict";
import test from "node:test";
import { compileDesign } from "../dist/index.js";
import { contextValues } from "./helpers/cascade.mjs";
import { srgb, tokensDesign } from "./helpers/designs.mjs";

const RED = "#ff0000";
const FORMULA = "var(--ui-color-primary-400)";
const DMS = { formulas: { light: { "--dms-accent-fill": FORMULA } } };

/** @type {Readonly<Record<"light" | "normal" | "dark" | "increased", readonly string[]>>} */
const APPLIES_IN = {
  light: ["light", "light, increased contrast"],
  normal: ["light", "dark", "a .dark part of a light page"],
  dark: [
    "dark",
    "dark, increased contrast",
    "a .dark part of a light page",
    "a .dark part of an increased-contrast page",
  ],
  increased: [
    "light, increased contrast",
    "dark, increased contrast",
    "a .dark part of an increased-contrast page",
  ],
};

const red = { $type: "color", $value: srgb(RED) };

/**
 * @param {string} css
 * @param {string} variable
 * @param {(context: string) => string | undefined} expected
 */
const assertContexts = (css, variable, expected) => {
  const values = contextValues(css, variable);
  assert.deepEqual(
    values,
    Object.fromEntries(
      Object.keys(values).map((context) => [context, expected(context)]),
    ),
  );
};

/** @typedef {Readonly<Record<"light" | "dark", Readonly<Record<string, string>>>>} SchemeValues */

/**
 * @param {{ resolved: SchemeValues, increasedContrast: SchemeValues }} compiled
 * @param {string} variable
 * @param {(context: string) => string | undefined} expected
 */
const assertResolved = (compiled, variable, expected) => {
  /** @type {readonly [string, Readonly<Record<string, string>>][]} */
  const contexts = [
    ["light", compiled.resolved.light],
    ["dark", compiled.resolved.dark],
    ["light, increased contrast", compiled.increasedContrast.light],
    ["dark, increased contrast", compiled.increasedContrast.dark],
  ];
  for (const [context, values] of contexts) {
    const value = expected(context);
    assert.equal(values[variable], value === RED ? RED : undefined, context);
  }
};

for (const [context, appliesIn] of Object.entries(APPLIES_IN)) {
  await test(`a token set only in ${context} replaces the DMS formula where the resolver applies it, and every other context keeps the formula, in the CSS and in the resolved values of each context; a compiler that lets :root carry the token into another context, or drops the formula there, fails it`, () => {
    const compiled = compileDesign(
      [tokensDesign({ [context]: { dms: { "accent-fill": red } } })],
      DMS,
    );
    /** @param {string} where */
    const expected = (where) => (appliesIn.includes(where) ? RED : FORMULA);
    assertContexts(compiled.css, "--dms-accent-fill", expected);
    assertResolved(compiled, "--dms-accent-fill", expected);
  });

  await test(`a token set only in ${context} of a variable without a formula holds where the resolver applies it, and a light or normal-contrast one also in every context :root reaches; a compiler that stops a light value at .dark, or lets a dark or contrast token reach light, fails it`, () => {
    const compiled = compileDesign([
      tokensDesign({ [context]: { brand: { glow: red } } }),
    ]);
    const fromRoot = context === "light" || context === "normal";
    /** @param {string} where */
    const expected = (where) =>
      fromRoot || appliesIn.includes(where) ? RED : undefined;
    assertContexts(compiled.css, "--brand-glow", expected);
    assertResolved(compiled, "--brand-glow", expected);
  });
}
