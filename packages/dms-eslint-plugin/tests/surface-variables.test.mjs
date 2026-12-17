import { RuleTester } from "eslint";
import dms from "../src/index.mjs";
import { fails, passes, vue } from "./helpers.mjs";

const css = new RuleTester({ plugins: { dms }, language: "dms/css" });

const unknown = (/** @type {string} */ name) =>
  `'${name}' is no variable of the design: use a token such as --ui-primary, or add it to design/.`;

const SURFACE_CLASSES =
  "rounded-(--dms-icon-well-radius) rounded-(--dms-icon-well-radius-sm) shadow-(--dms-card-shadow) shadow-(--dms-control-shadow) shadow-(--dms-control-shadow-flat) shadow-(--dms-control-shadow-tile)";

for (const rule of [
  "no-unknown-variable",
  "no-raw-shadow",
  "no-off-scale-radius",
  "no-raw-border-width",
  "no-hard-colour",
  "no-arbitrary-layer",
]) {
  vue.run(
    `${rule} on the variables of the icon wells and surfaces`,
    dms.rules[rule],
    {
      valid: [
        passes(
          "the radius of the wells and the shadows of the cards and controls are variables of the design; a vocabulary that lacks one reports it",
          `<div class="${SURFACE_CLASSES}" />`,
        ),
      ],
      invalid: [],
    },
  );
}

vue.run(
  "no-unknown-variable on a near miss of a surface variable",
  dms.rules["no-unknown-variable"],
  {
    valid: [],
    invalid: [
      fails(
        "a variable that merely starts like an output is no variable of the design; a prefix match accepts it",
        '<div class="shadow-(--dms-control-shadow-big) rounded-(--dms-icon-well-radius-lg) border-(--dms-card-border)" />',
        [
          unknown("--dms-control-shadow-big"),
          unknown("--dms-icon-well-radius-lg"),
          unknown("--dms-card-border"),
        ],
      ),
    ],
  },
);

for (const rule of [
  "no-unknown-variable",
  "no-raw-shadow",
  "no-off-scale-radius",
  "no-raw-border-width",
]) {
  css.run(
    `${rule} in a stylesheet that reads the surface variables`,
    dms.rules[rule],
    {
      valid: [
        {
          name: "a card reads its border width and shadow, a well its radius and a button its control shadow; a vocabulary that lacks one, or a border width rule that reports a variable, fails it",
          filename: "main.css",
          code: ".card { border: var(--dms-card-border-width) solid var(--ui-border); box-shadow: var(--dms-card-shadow); }\n.well { border-radius: var(--dms-icon-well-radius); }\n.chip { border-radius: var(--dms-icon-well-radius-sm); }\n.btn { box-shadow: var(--dms-control-shadow), var(--dms-control-shadow-flat), var(--dms-control-shadow-tile); }\n",
        },
      ],
      invalid: [],
    },
  );
}
