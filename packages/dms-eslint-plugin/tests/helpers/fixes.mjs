/**
 * @typedef {import("eslint").RuleTester.InvalidTestCase} InvalidCase
 */

/**
 * @param {string} name
 * @param {string} html The markup of a template.
 * @param {string[]} messages The messages the markup reports, in order.
 * @param {string | null} output The markup after the fix, or `null` when the fix leaves it as it is.
 * @param {string} [filename]
 * @returns {InvalidCase} A `.vue` template whose fix writes `output`.
 */
export const fixed = (name, html, messages, output, filename = "Card.vue") => ({
  name,
  filename,
  code: `<template>${html}</template>`,
  errors: messages.map((message) => ({ message })),
  output: output === null ? null : `<template>${output}</template>`,
});

/**
 * @param {string} name
 * @param {string} code
 * @param {string[]} messages
 * @param {string | null} output
 * @param {string} filename
 * @returns {InvalidCase} A file whose fix writes `output`.
 */
export const fixedFile = (name, code, messages, output, filename) => ({
  name,
  filename,
  code,
  errors: messages.map((message) => ({ message })),
  output,
});
