import { RuleTester } from "eslint";
import dms from "../../src/index.mjs";

export const MAIL_SPACING =
  "spacing comes from the spacing scale, a whole number of pixels";
export const EMAIL_FILE = "app/emails/EmailX.vue";
export const css = new RuleTester({ plugins: { dms }, language: "dms/css" });

/**
 * @param {string} name
 * @param {string} style The `style` attribute of a paragraph of an e-mail template.
 * @returns {import("../helpers.mjs").ValidCase} A template in an `emails` folder.
 */
export const mail = (name, style) => ({
  name,
  filename: EMAIL_FILE,
  code: `<template><p style="${style}" /></template>`,
});

/**
 * @param {string} name
 * @param {string} style
 * @param {string[]} messages
 * @returns {import("../helpers.mjs").InvalidCase} A template in an `emails` folder that reports `messages`.
 */
export const mailFails = (name, style, messages) => ({
  ...mail(name, style),
  errors: messages.map((message) => ({ message })),
});

/**
 * @param {string} name
 * @param {string} style
 * @param {string[]} messages
 * @returns {import("../helpers.mjs").InvalidCase} A template outside any e-mail that reports `messages`.
 */
export const pageFails = (name, style, messages) => ({
  name,
  filename: "Card.vue",
  code: `<template><p style="${style}" /></template>`,
  errors: messages.map((message) => ({ message })),
});

/**
 * @param {string} name
 * @param {string} advice
 * @returns {string} The message of a variable an e-mail reads.
 */
export const dropped = (name, advice) =>
  `'${name}' is a CSS variable, which mail clients drop: ${advice} in this e-mail.`;
export const GENERIC = "write its value out";
