import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { TEXT, TYPE, VUE_OPTIONS } from "./helpers.mjs";

const vue = new RuleTester({ languageOptions: VUE_OPTIONS });
const css = new RuleTester({ plugins: { dms }, language: "dms/css" });

const WEIGHT_VARIABLE = "var(--font-weight-semibold)";
const OFF_SCALE = `font: ${WEIGHT_VARIABLE} 9.5px/1.5 Inter`;
const SIZE_VARIABLE = "font: 600 var(--text-sm)/1.5 Inter";
const BOTH_VARIABLES = `font: ${WEIGHT_VARIABLE} var(--text-sm)/var(--leading-normal) Inter`;
const WEIGHT_AND_SIZE_VARIABLES = `font: ${WEIGHT_VARIABLE} var(--text-sm)/1.5 Inter`;

/** The messages a `font` shorthand with a variable weight reports for its off-scale size and line height. */
const offScale = (declaration) => ({
  text: `Use var(--text-3xs) for 9.5px in '${declaration}': ${TEXT}.`,
  leading: `Use var(--leading-normal) for 1.5 in '${declaration}': ${TYPE}.`,
});

/**
 * @typedef {{ context: string, filename: string, wrap: (declaration: string) => string }} Context
 * @type {Context[]}
 */
const CONTEXTS = [
  {
    context: "a style attribute",
    filename: "Card.vue",
    wrap: (declaration) => `<template><p style="${declaration}" /></template>`,
  },
  {
    context: "a bound style",
    filename: "Card.vue",
    wrap: (declaration) =>
      `<template><p :style="{ font: '${declaration.slice("font: ".length)}' }" /></template>`,
  },
  {
    context: "a style block",
    filename: "Card.vue",
    wrap: (declaration) =>
      `<template><p /></template>\n<style>\n.a { ${declaration} }\n</style>\n`,
  },
  {
    context: "a stylesheet",
    filename: "main.css",
    wrap: (declaration) => `.a { ${declaration} }\n`,
  },
];

for (const { context, filename, wrap } of CONTEXTS) {
  const tester = filename.endsWith(".css") ? css : vue;
  const messages = offScale(OFF_SCALE);
  tester.run(
    `a font shorthand with a variable weight in ${context}: size`,
    dms.rules["no-off-scale-text"],
    {
      valid: [
        {
          name: "a variable size after a numeric weight is a size",
          filename,
          code: wrap(SIZE_VARIABLE),
        },
        {
          name: "a variable weight, a variable size and a variable line height pass",
          filename,
          code: wrap(BOTH_VARIABLES),
        },
      ],
      invalid: [
        {
          name: "a variable weight does not hide an off-scale size",
          filename,
          code: wrap(OFF_SCALE),
          errors: [{ message: messages.text }],
        },
      ],
    },
  );
  tester.run(
    `a font shorthand with a variable weight in ${context}: line height`,
    dms.rules["no-off-scale-typography"],
    {
      valid: [
        {
          name: "a variable weight and a variable size, with a line height on the scale",
          filename,
          code: wrap(
            `font: ${WEIGHT_VARIABLE} var(--text-sm)/var(--leading-normal) Inter`,
          ),
        },
      ],
      invalid: [
        {
          name: "a variable weight does not hide an off-scale line height",
          filename,
          code: wrap(OFF_SCALE),
          errors: [{ message: messages.leading }],
        },
        {
          name: "a variable size after a numeric weight keeps its off-scale line height reported",
          filename,
          code: wrap(SIZE_VARIABLE),
          errors: [
            {
              message: `Use var(--font-weight-semibold) for 600 in '${SIZE_VARIABLE}': ${TYPE}.`,
            },
            { message: offScale(SIZE_VARIABLE).leading },
          ],
        },
        {
          name: "a variable weight before a variable size does not hide an off-scale line height",
          filename,
          code: wrap(WEIGHT_AND_SIZE_VARIABLES),
          errors: [{ message: offScale(WEIGHT_AND_SIZE_VARIABLES).leading }],
        },
      ],
    },
  );
}
