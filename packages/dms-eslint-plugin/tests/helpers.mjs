import tsParser from "@typescript-eslint/parser";
import { RuleTester } from "eslint";
import vueParser from "vue-eslint-parser";

/**
 * @typedef {import("eslint").RuleTester.ValidTestCase} ValidCase
 * @typedef {import("eslint").RuleTester.InvalidTestCase} InvalidCase
 */

export const VUE_OPTIONS = {
  parser: vueParser,
  parserOptions: {
    parser: tsParser,
    ecmaVersion: "latest",
    sourceType: "module",
  },
};
export const vue = new RuleTester({ languageOptions: VUE_OPTIONS });
export const typescript = new RuleTester({
  languageOptions: { parser: tsParser },
});

/**
 * @param {string} name
 * @param {string} html
 * @returns {ValidCase} A template that passes.
 */
export const passes = (name, html) => ({
  name,
  filename: "Card.vue",
  code: `<template>${html}</template>`,
});

/**
 * @param {string} name
 * @param {string} code
 * @param {string[]} messages
 * @returns {InvalidCase} A `.vue` file that reports `messages` in order.
 */
export const fails = (name, code, messages) => ({
  name,
  filename: "Card.vue",
  code: code.startsWith("<script") ? code : `<template>${code}</template>`,
  errors: messages.map((message) => ({ message })),
});

/**
 * @param {string} replacement
 * @param {string} token
 * @param {string} reason
 * @returns {string} The message that names `replacement` for `token`.
 */
export const use = (replacement, token, reason) =>
  `Use ${replacement} instead of '${token}': ${reason}.`;
export const TEXT = "text sizes come from the type scale";
export const TYPE =
  "weights, line heights and letter spacing come from the type scale";
export const RADIUS = "radii come from the radius scale";
export const THEME_VARIABLE =
  "use a theme variable such as var(--ui-primary), var(--ui-bg-elevated), var(--ui-text-muted) or var(--ui-chart-1).";
export const BG_CHOICES =
  "use a role such as bg-primary, or bg-default, bg-muted, bg-elevated, bg-accented or bg-inverted.";
export const SHADOW_CHOICES =
  "use shadow-xs, shadow-sm, shadow-md, shadow-lg, shadow-halo, shadow-glow, shadow-edge, shadow-edge-end, shadow-(--dms-shadow-card) or shadow-(--dms-shadow-pop).";
export const HALO = "a halo is a ring, or shadow-halo for a status halo";
export const SPACING =
  "spacing comes from the spacing scale, a multiple of 0.25 times --spacing";
export const ADD_STEP = "or add a step to the type scale in design/";
/** @param {string} atom @param {string} element @param {string} [alternative] The registered DMS atoms the message offers beside `atom`. */
export const control = (atom, element, alternative) =>
  `Use <${atom}> instead of a raw <${element}>${alternative ? `, or ${alternative}` : ""}: controls come from the design system's atoms.`;
export const ROW_BUTTON = "<DmsRowButton> for a row button";
export const DROP_ZONE = "<DmsDropZone> for a drop zone";
export const RADIO_ROW = "<DmsRadioRow> for a radio row";
export const GRID_TABLE = "<DmsGridTable> for a grid table";
/** @param {string} replacement @param {string} token @param {string} role @param {string} [category] The colour utility whose `data-1` to `data-8` colours the message offers for a category. */
export const role = (replacement, token, role, category) =>
  use(
    replacement,
    token,
    `colours come from the theme roles, here ${role}${category ? `, or ${category}-data-1 to ${category}-data-8 for a category` : ""}`,
  );
/** @param {string} literal */
export const hardColour = (literal) =>
  `'${literal}' hard-codes a colour: ${THEME_VARIABLE}`;
